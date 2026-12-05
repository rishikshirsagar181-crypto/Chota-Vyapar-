import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  OperationType,
  db,
  handleFirestoreError,
  makeInviteId,
  makeSafeId,
  stripUndefined,
} from '../lib/firebase';
import {
  AuditAction,
  AuditLog,
  BalanceType,
  BusinessProfile,
  ERPState,
  Invoice,
  Item,
  ItemBatch,
  LedgerPayment,
  ParkedBill,
  Party,
  ShopBackup,
  ShopInvite,
  ShopMember,
  StockMovement,
  UserRole,
} from '../types/erp';
import { getExpiryStatus, getTodayISO } from '../utils/gst';
import { useAuth } from './AuthContext';

export interface PartyBalanceInfo {
  partyId: string;
  netSigned: number;
  amount: number;
  type: BalanceType;
}

export interface StockAlertItem {
  item: Item;
  totalStock: number;
  isLowStock: boolean;
  expiredBatches: number;
  expiringSoonBatches: number;
  nearestExpiry: string;
}

interface ERPContextValue {
  state: ERPState;
  loadingShop: boolean;
  partyBalances: Record<string, PartyBalanceInfo>;
  stockAlerts: StockAlertItem[];
  totalReceivables: number;
  totalPayables: number;
  saveItem: (item: Omit<Item, 'shopId'>) => Promise<void>;
  deleteItem: (itemId: string) => Promise<void>;
  adjustBatchStock: (
    itemId: string,
    batchId: string,
    deltaQty: number,
    notes?: string
  ) => Promise<void>;
  saveOrUpdateBatch: (
    itemId: string,
    batch: ItemBatch,
    notes?: string
  ) => Promise<void>;
  deleteBatch: (itemId: string, batchId: string) => Promise<void>;
  addStockMovement: (
    draft: Omit<StockMovement, 'id' | 'shopId'>,
    applyToBatch?: boolean
  ) => Promise<void>;
  updateStockMovement: (
    movementId: string,
    patch: Omit<StockMovement, 'id' | 'shopId'>
  ) => Promise<void>;
  deleteStockMovement: (movementId: string) => Promise<void>;
  saveParty: (party: Omit<Party, 'shopId'>) => Promise<void>;
  deleteParty: (partyId: string) => Promise<void>;
  createInvoice: (
    draft: Omit<Invoice, 'id' | 'shopId' | 'invoiceNo' | 'createdAt' | 'createdByUid'>
  ) => Promise<Invoice>;
  updateInvoice: (
    invoiceId: string,
    draft: Omit<Invoice, 'id' | 'shopId' | 'invoiceNo' | 'createdAt' | 'createdByUid'>
  ) => Promise<Invoice>;
  deleteInvoice: (invoiceId: string) => Promise<void>;
  addPayment: (
    draft: Omit<LedgerPayment, 'id' | 'shopId' | 'voucherNo' | 'createdAt' | 'createdByUid'>
  ) => Promise<LedgerPayment>;
  updatePayment: (
    paymentId: string,
    draft: Omit<LedgerPayment, 'id' | 'shopId' | 'voucherNo' | 'createdAt' | 'createdByUid'>
  ) => Promise<LedgerPayment>;
  deletePayment: (paymentId: string) => Promise<void>;
  saveParkedBill: (bill: Omit<ParkedBill, 'shopId' | 'updatedByUid'>) => Promise<void>;
  deleteParkedBill: (billId: string) => Promise<void>;
  updateBusiness: (patch: Partial<BusinessProfile>) => Promise<void>;
  inviteStaff: (email: string, displayName: string, role: UserRole) => Promise<void>;
  updateInvite: (inviteId: string, displayName: string, role: UserRole) => Promise<void>;
  revokeInvite: (inviteId: string) => Promise<void>;
  updateMemberRole: (uid: string, role: UserRole) => Promise<void>;
  updateMemberProfile: (
    uid: string,
    patch: { displayName: string; role: UserRole; status: 'active' | 'disabled' }
  ) => Promise<void>;
  toggleMemberStatus: (uid: string, status: 'active' | 'disabled') => Promise<void>;
  deleteMember: (uid: string) => Promise<void>;
  createBackup: (trigger: 'AUTO' | 'MANUAL') => Promise<ShopBackup>;
  restoreBackup: (backup: ShopBackup) => Promise<void>;
  deleteBackup: (backupId: string) => Promise<void>;
}

const EMPTY_BUSINESS: BusinessProfile = {
  id: '',
  ownerUid: '',
  companyName: '',
  shopCategory: 'General Wholesale & Retail',
  tagline: '',
  gstin: '',
  stateCode: '27',
  stateName: 'Maharashtra',
  address: '',
  phone: '',
  email: '',
  upiId: '',
  bankName: '',
  accountNo: '',
  ifsc: '',
  salePrefix: 'INV-',
  purchasePrefix: 'PUR-',
  terms: '',
  nextSaleSeq: 1,
  nextPurchaseSeq: 1,
  nextVoucherSeq: 1,
  backupScheduleHours: 24,
};

const ERPContext = createContext<ERPContextValue | null>(null);

function addOneYearISO(dateStr: string): string {
  const base = dateStr ? new Date(dateStr) : new Date();
  if (Number.isNaN(base.getTime())) {
    const d = new Date();
    d.setFullYear(d.getFullYear() + 1);
    return d.toISOString().slice(0, 10);
  }
  base.setFullYear(base.getFullYear() + 1);
  return base.toISOString().slice(0, 10);
}

export const ERPProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, activeShopId, member, isAdmin } = useAuth();

  const [business, setBusiness] = useState<BusinessProfile>(EMPTY_BUSINESS);
  const [items, setItems] = useState<Item[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<LedgerPayment[]>([]);
  const [stockMovements, setStockMovements] = useState<StockMovement[]>([]);
  const [parkedBills, setParkedBills] = useState<ParkedBill[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [backups, setBackups] = useState<ShopBackup[]>([]);
  const [members, setMembers] = useState<ShopMember[]>([]);
  const [invites, setInvites] = useState<ShopInvite[]>([]);
  const [loadingShop, setLoadingShop] = useState(true);

  useEffect(() => {
    if (!activeShopId || !user || !member) {
      setBusiness(EMPTY_BUSINESS);
      setItems([]);
      setParties([]);
      setInvoices([]);
      setPayments([]);
      setStockMovements([]);
      setParkedBills([]);
      setAuditLogs([]);
      setBackups([]);
      setMembers([]);
      setInvites([]);
      setLoadingShop(false);
      return;
    }

    setLoadingShop(true);
    const unsubs: (() => void)[] = [];

    // Shop Document
    unsubs.push(
      onSnapshot(
        doc(db, 'shops', activeShopId),
        (snap) => {
          if (snap.exists()) {
            setBusiness(snap.data() as BusinessProfile);
          }
          setLoadingShop(false);
        },
        (err) => handleFirestoreError(err, OperationType.GET, `shops/${activeShopId}`)
      )
    );

    // Items
    unsubs.push(
      onSnapshot(
        collection(db, 'shops', activeShopId, 'items'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Item);
          list.sort((a, b) => a.name.localeCompare(b.name));
          setItems(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/items`)
      )
    );

    // Parties
    unsubs.push(
      onSnapshot(
        collection(db, 'shops', activeShopId, 'parties'),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as Party);
          list.sort((a, b) => a.name.localeCompare(b.name));
          setParties(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/parties`)
      )
    );

    // Invoices (latest 500)
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'shops', activeShopId, 'invoices'),
          orderBy('createdAt', 'desc'),
          limit(500)
        ),
        (snap) => setInvoices(snap.docs.map((d) => d.data() as Invoice)),
        (err) =>
          handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/invoices`)
      )
    );

    // Payments (latest 500)
    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'shops', activeShopId, 'payments'),
          orderBy('createdAt', 'desc'),
          limit(500)
        ),
        (snap) => setPayments(snap.docs.map((d) => d.data() as LedgerPayment)),
        (err) =>
          handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/payments`)
      )
    );

    // Stock Movements (latest 500)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'shops', activeShopId, 'stockMovements'), limit(500)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as StockMovement);
          list.sort((a, b) => b.id.localeCompare(a.id));
          setStockMovements(list);
        },
        (err) =>
          handleFirestoreError(
            err,
            OperationType.LIST,
            `shops/${activeShopId}/stockMovements`
          )
      )
    );

    // Parked Bills (Multi-Tab Hold Bills)
    unsubs.push(
      onSnapshot(
        collection(db, 'shops', activeShopId, 'parkedBills'),
        (snap) => setParkedBills(snap.docs.map((d) => d.data() as ParkedBill)),
        (err) =>
          handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/parkedBills`)
      )
    );

    // Admin-only listeners: Members, Invites, Audit Logs, Backups
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          collection(db, 'shops', activeShopId, 'members'),
          (snap) => setMembers(snap.docs.map((d) => d.data() as ShopMember)),
          (err) =>
            handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/members`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'shopInvites'), where('invitedByUid', '==', user.uid)),
          (snap) =>
            setInvites(
              snap.docs
                .map((d) => d.data() as ShopInvite)
                .filter((i) => i.shopId === activeShopId)
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'shopInvites')
        )
      );

      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'shops', activeShopId, 'auditLogs'),
            orderBy('createdAt', 'desc'),
            limit(500)
          ),
          (snap) =>
            setAuditLogs(
              snap.docs.map((d) => {
                const raw = d.data() as AuditLog & { createdAt?: { toMillis?: () => number } };
                return {
                  ...raw,
                  createdAtMs: raw.createdAt?.toMillis ? raw.createdAt.toMillis() : Date.now(),
                };
              })
            ),
          (err) =>
            handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/auditLogs`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'shops', activeShopId, 'backups'),
            orderBy('createdAt', 'desc'),
            limit(30)
          ),
          (snap) =>
            setBackups(
              snap.docs.map((d) => {
                const raw = d.data() as ShopBackup & { createdAt?: { toMillis?: () => number } };
                return {
                  ...raw,
                  createdAtMs: raw.createdAt?.toMillis ? raw.createdAt.toMillis() : Date.now(),
                };
              })
            ),
          (err) =>
            handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/backups`)
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [activeShopId, user, member, isAdmin]);

  const recordAudit = useCallback(
    async (params: {
      action: AuditAction;
      entityType: string;
      entityId: string;
      entityName: string;
      summary: string;
    }) => {
      if (!activeShopId || !user || !member) return;
      const logId = makeSafeId('log');
      const path = `shops/${activeShopId}/auditLogs/${logId}`;
      const actorEmail = (
        user.email ||
        user.providerData?.[0]?.email ||
        member.email ||
        ''
      )
        .trim()
        .toLowerCase();
      try {
        await setDoc(doc(db, 'shops', activeShopId, 'auditLogs', logId), {
          id: logId,
          shopId: activeShopId,
          actorUid: user.uid,
          actorName: (member.displayName || user.displayName || actorEmail || 'User').slice(0, 120),
          actorEmail: actorEmail.slice(0, 200),
          actorRole: member.role,
          action: params.action,
          entityType: params.entityType.slice(0, 40),
          entityId: params.entityId.slice(0, 128),
          entityName: params.entityName.slice(0, 200),
          summary: params.summary.slice(0, 500),
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [activeShopId, user, member]
  );

  const saveItem = async (itemInput: Omit<Item, 'shopId'>) => {
    if (!activeShopId) return;
    const exists = items.some((i) => i.id === itemInput.id);
    const fullItem: Item = stripUndefined({
      ...itemInput,
      shopId: activeShopId,
    });
    const path = `shops/${activeShopId}/items/${fullItem.id}`;
    try {
      await setDoc(doc(db, 'shops', activeShopId, 'items', fullItem.id), fullItem);
      if (!exists) {
        for (const b of fullItem.batches) {
          if (b.stockQty !== 0) {
            const smId = makeSafeId('sm');
            await setDoc(doc(db, 'shops', activeShopId, 'stockMovements', smId), {
              id: smId,
              shopId: activeShopId,
              date: getTodayISO(),
              itemId: fullItem.id,
              itemName: fullItem.name.slice(0, 200),
              batchId: b.id,
              batchNo: b.batchNo.slice(0, 64),
              type: 'OPENING',
              qtyDelta: b.stockQty,
              refNo: 'OPENING',
              notes: 'Initial opening stock',
            });
          }
        }
      }
      await recordAudit({
        action: exists ? 'UPDATE' : 'CREATE',
        entityType: 'ITEM',
        entityId: fullItem.id,
        entityName: fullItem.name,
        summary: exists
          ? `Updated item "${fullItem.name}" (HSN ${fullItem.hsn}, GST ${fullItem.gstRate}%)`
          : `Added new item "${fullItem.name}" (HSN ${fullItem.hsn}, GST ${fullItem.gstRate}%)`,
      });
    } catch (err) {
      handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteItem = async (itemId: string) => {
    if (!activeShopId) return;
    const target = items.find((i) => i.id === itemId);
    const path = `shops/${activeShopId}/items/${itemId}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'items', itemId));
      await recordAudit({
        action: 'DELETE',
        entityType: 'ITEM',
        entityId: itemId,
        entityName: target?.name || itemId,
        summary: `Deleted item "${target?.name || itemId}" from Item Master`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const adjustBatchStock = async (
    itemId: string,
    batchId: string,
    deltaQty: number,
    notes?: string
  ) => {
    if (!activeShopId) return;
    const item = items.find((i) => i.id === itemId);
    if (!item) return;

    let targetBatchNo = '';
    const nextBatches = item.batches.map((b) => {
      if (b.id !== batchId) return b;
      targetBatchNo = b.batchNo;
      const nextQty = Math.round((b.stockQty + deltaQty) * 1000) / 1000;
      return { ...b, stockQty: Math.max(0, nextQty) };
    });

    const path = `shops/${activeShopId}/items/${itemId}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'items', itemId), {
        batches: nextBatches,
        updatedAt: getTodayISO(),
      });
      const smId = makeSafeId('sm');
      await setDoc(
        doc(db, 'shops', activeShopId, 'stockMovements', smId),
        stripUndefined({
          id: smId,
          shopId: activeShopId,
          date: getTodayISO(),
          itemId,
          itemName: item.name.slice(0, 200),
          batchId,
          batchNo: targetBatchNo.slice(0, 64),
          type: 'ADJUSTMENT',
          qtyDelta: deltaQty,
          refNo: 'ADJ',
          notes: (notes || 'Manual stock adjustment').slice(0, 200),
        })
      );
      await recordAudit({
        action: 'UPDATE',
        entityType: 'STOCK',
        entityId: itemId,
        entityName: `${item.name} (${targetBatchNo})`,
        summary: `Adjusted stock by ${deltaQty >= 0 ? `+${deltaQty}` : deltaQty} ${item.unit}. Reason: ${
          notes || 'Manual adjustment'
        }`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const saveOrUpdateBatch = async (
    itemId: string,
    batchInput: ItemBatch,
    notes?: string
  ) => {
    if (!activeShopId) return;
    const item = items.find((i) => i.id === itemId);
    if (!item) return;

    const cleanBatch: ItemBatch = {
      id: batchInput.id || makeSafeId('b'),
      batchNo: batchInput.batchNo.trim().toUpperCase().slice(0, 64),
      expiryDate: batchInput.expiryDate || addOneYearISO(getTodayISO()),
      stockQty: Math.max(0, Math.round((Number(batchInput.stockQty) || 0) * 1000) / 1000),
      mrp: Math.max(0, Number(batchInput.mrp) || 0),
      saleRate: Math.max(0, Number(batchInput.saleRate) || 0),
      purchaseRate: Math.max(0, Number(batchInput.purchaseRate) || 0),
    };

    const existingBatch = item.batches.find((b) => b.id === cleanBatch.id);
    const nextBatches = existingBatch
      ? item.batches.map((b) => (b.id === cleanBatch.id ? cleanBatch : b))
      : [...item.batches, cleanBatch].slice(0, 50);

    const qtyDelta = existingBatch
      ? Math.round((cleanBatch.stockQty - existingBatch.stockQty) * 1000) / 1000
      : cleanBatch.stockQty;

    const path = `shops/${activeShopId}/items/${itemId}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'items', itemId), {
        batches: nextBatches,
        updatedAt: getTodayISO(),
      });

      if (qtyDelta !== 0) {
        const smId = makeSafeId('sm');
        await setDoc(
          doc(db, 'shops', activeShopId, 'stockMovements', smId),
          stripUndefined({
            id: smId,
            shopId: activeShopId,
            date: getTodayISO(),
            itemId,
            itemName: item.name.slice(0, 200),
            batchId: cleanBatch.id,
            batchNo: cleanBatch.batchNo,
            type: existingBatch ? 'ADJUSTMENT' : 'OPENING',
            qtyDelta,
            refNo: existingBatch ? 'BATCH-EDIT' : 'BATCH-ADD',
            notes: (notes || (existingBatch ? 'Batch updated' : 'New batch added')).slice(0, 200),
          })
        );
      }

      await recordAudit({
        action: existingBatch ? 'UPDATE' : 'CREATE',
        entityType: 'BATCH',
        entityId: cleanBatch.id,
        entityName: `${item.name} (${cleanBatch.batchNo})`,
        summary: `${existingBatch ? 'Updated' : 'Added'} batch ${cleanBatch.batchNo} · Qty ${cleanBatch.stockQty} ${item.unit}, MRP ₹${cleanBatch.mrp}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteBatch = async (itemId: string, batchId: string) => {
    if (!activeShopId) return;
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    const targetBatch = item.batches.find((b) => b.id === batchId);
    if (!targetBatch) return;
    if (item.batches.length <= 1) {
      throw new Error('Cannot remove the only remaining batch of an item. Delete the item or set stock to 0.');
    }

    const nextBatches = item.batches.filter((b) => b.id !== batchId);
    const path = `shops/${activeShopId}/items/${itemId}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'items', itemId), {
        batches: nextBatches,
        updatedAt: getTodayISO(),
      });
      await recordAudit({
        action: 'DELETE',
        entityType: 'BATCH',
        entityId: batchId,
        entityName: `${item.name} (${targetBatch.batchNo})`,
        summary: `Deleted batch ${targetBatch.batchNo} from "${item.name}"`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const addStockMovement = async (
    draft: Omit<StockMovement, 'id' | 'shopId'>,
    applyToBatch = false
  ) => {
    if (!activeShopId) return;
    const smId = makeSafeId('sm');
    const path = `shops/${activeShopId}/stockMovements/${smId}`;
    const cleanMovement: StockMovement = stripUndefined({
      ...draft,
      id: smId,
      shopId: activeShopId,
      itemName: draft.itemName.slice(0, 200),
      batchNo: draft.batchNo.slice(0, 64),
      refNo: (draft.refNo || 'MANUAL').slice(0, 64),
      notes: draft.notes ? draft.notes.slice(0, 200) : undefined,
    });

    try {
      await setDoc(doc(db, 'shops', activeShopId, 'stockMovements', smId), cleanMovement);
      if (applyToBatch && draft.qtyDelta !== 0) {
        const item = items.find((i) => i.id === draft.itemId);
        if (item) {
          const nextBatches = item.batches.map((b) =>
            b.id === draft.batchId
              ? { ...b, stockQty: Math.max(0, Math.round((b.stockQty + draft.qtyDelta) * 1000) / 1000) }
              : b
          );
          await updateDoc(doc(db, 'shops', activeShopId, 'items', item.id), {
            batches: nextBatches,
            updatedAt: getTodayISO(),
          });
        }
      }
      await recordAudit({
        action: 'CREATE',
        entityType: 'STOCK_MOVEMENT',
        entityId: smId,
        entityName: `${cleanMovement.itemName} (${cleanMovement.batchNo})`,
        summary: `Added stock movement (${cleanMovement.type}) ${cleanMovement.qtyDelta >= 0 ? `+${cleanMovement.qtyDelta}` : cleanMovement.qtyDelta} · Ref ${cleanMovement.refNo}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateStockMovement = async (
    movementId: string,
    patch: Omit<StockMovement, 'id' | 'shopId'>
  ) => {
    if (!activeShopId) return;
    const path = `shops/${activeShopId}/stockMovements/${movementId}`;
    const fullDoc: StockMovement = stripUndefined({
      ...patch,
      id: movementId,
      shopId: activeShopId,
      itemName: patch.itemName.slice(0, 200),
      batchNo: patch.batchNo.slice(0, 64),
      refNo: (patch.refNo || 'MANUAL').slice(0, 64),
      notes: patch.notes ? patch.notes.slice(0, 200) : undefined,
    });
    try {
      await setDoc(doc(db, 'shops', activeShopId, 'stockMovements', movementId), fullDoc);
      await recordAudit({
        action: 'UPDATE',
        entityType: 'STOCK_MOVEMENT',
        entityId: movementId,
        entityName: `${fullDoc.itemName} (${fullDoc.batchNo})`,
        summary: `Updated stock movement (${fullDoc.type}) to qty ${fullDoc.qtyDelta} · Ref ${fullDoc.refNo}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteStockMovement = async (movementId: string) => {
    if (!activeShopId) return;
    const target = stockMovements.find((m) => m.id === movementId);
    const path = `shops/${activeShopId}/stockMovements/${movementId}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'stockMovements', movementId));
      await recordAudit({
        action: 'DELETE',
        entityType: 'STOCK_MOVEMENT',
        entityId: movementId,
        entityName: target ? `${target.itemName} (${target.refNo})` : movementId,
        summary: `Deleted stock movement entry ${target?.refNo || movementId}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const saveParty = async (partyInput: Omit<Party, 'shopId'>) => {
    if (!activeShopId) return;
    const exists = parties.some((p) => p.id === partyInput.id);
    const fullParty: Party = stripUndefined({
      ...partyInput,
      shopId: activeShopId,
    });
    const path = `shops/${activeShopId}/parties/${fullParty.id}`;
    try {
      await setDoc(doc(db, 'shops', activeShopId, 'parties', fullParty.id), fullParty);
      await recordAudit({
        action: exists ? 'UPDATE' : 'CREATE',
        entityType: 'PARTY',
        entityId: fullParty.id,
        entityName: fullParty.name,
        summary: exists
          ? `Updated ${fullParty.type} "${fullParty.name}" (${fullParty.stateName})`
          : `Added ${fullParty.type} "${fullParty.name}" (${fullParty.gstin || 'Unregistered'})`,
      });
    } catch (err) {
      handleFirestoreError(err, exists ? OperationType.UPDATE : OperationType.CREATE, path);
    }
  };

  const deleteParty = async (partyId: string) => {
    if (!activeShopId) return;
    const target = parties.find((p) => p.id === partyId);
    const path = `shops/${activeShopId}/parties/${partyId}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'parties', partyId));
      await recordAudit({
        action: 'DELETE',
        entityType: 'PARTY',
        entityId: partyId,
        entityName: target?.name || partyId,
        summary: `Deleted party "${target?.name || partyId}"`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const createInvoice = async (
    draft: Omit<Invoice, 'id' | 'shopId' | 'invoiceNo' | 'createdAt' | 'createdByUid'>
  ): Promise<Invoice> => {
    if (!activeShopId || !user) {
      throw new Error('Not signed into a shop session.');
    }
    const invoiceId = makeSafeId('inv');
    const shopRef = doc(db, 'shops', activeShopId);

    let committedInvoice: Invoice | null = null;

    try {
      committedInvoice = await runTransaction(db, async (tx) => {
        // 1. Atomic reads first
        const shopSnap = await tx.get(shopRef);
        if (!shopSnap.exists()) {
          throw new Error('Shop record not found.');
        }
        const shopData = shopSnap.data() as BusinessProfile;

        const uniqueItemIds = Array.from(new Set(draft.items.map((li) => li.itemId)));
        const itemDocs = new Map<string, Item>();
        for (const itemId of uniqueItemIds) {
          const itemSnap = await tx.get(doc(db, 'shops', activeShopId, 'items', itemId));
          if (itemSnap.exists()) {
            itemDocs.set(itemId, itemSnap.data() as Item);
          }
        }

        // 2. Compute authoritative invoice number
        const isPurchase = draft.type === 'PURCHASE';
        const isReturn = draft.type === 'RETURN';
        const seq = isPurchase ? shopData.nextPurchaseSeq || 1 : shopData.nextSaleSeq || 1;
        const prefix = isPurchase
          ? shopData.purchasePrefix || 'PUR-'
          : isReturn
            ? 'CN-'
            : shopData.salePrefix || 'INV-';
        const invoiceNo = `${prefix}${String(seq).padStart(4, '0')}`;

        const newInvoice: Invoice = stripUndefined({
          ...draft,
          id: invoiceId,
          shopId: activeShopId,
          invoiceNo,
          createdAt: new Date().toISOString(),
          createdByUid: user.uid,
        });

        // 3. Writes: Invoice + Item Batches + Stock Movements + Seq Increment
        tx.set(doc(db, 'shops', activeShopId, 'invoices', invoiceId), newInvoice);

        for (const [itemId, item] of itemDocs.entries()) {
          const matchedLines = newInvoice.items.filter((li) => li.itemId === itemId);
          if (matchedLines.length === 0) continue;

          const handledBatchIds = new Set<string>();
          const updatedBatches: ItemBatch[] = item.batches.map((b) => {
            const batchLines = matchedLines.filter((li) => li.batchId === b.id);
            if (batchLines.length === 0) return b;
            handledBatchIds.add(b.id);

            const totalUnits = batchLines.reduce((sum, li) => sum + li.qty + li.freeQty, 0);
            const delta = draft.type === 'SALE' ? -totalUnits : totalUnits;

            const smId = makeSafeId('sm');
            tx.set(
              doc(db, 'shops', activeShopId, 'stockMovements', smId),
              stripUndefined({
                id: smId,
                shopId: activeShopId,
                date: newInvoice.date,
                itemId: item.id,
                itemName: item.name.slice(0, 200),
                batchId: b.id,
                batchNo: b.batchNo.slice(0, 64),
                type: draft.type,
                qtyDelta: delta,
                refNo: newInvoice.invoiceNo,
                notes: batchLines
                  .map((l) => (l.freeQty > 0 ? `${l.qty}+${l.freeQty} Free` : `${l.qty} ${l.unit}`))
                  .join(', ')
                  .slice(0, 200),
              })
            );

            const nextQty = Math.round((b.stockQty + delta) * 1000) / 1000;
            return {
              ...b,
              stockQty: Math.max(0, nextQty),
              purchaseRate: isPurchase ? batchLines[0].rate : b.purchaseRate,
            };
          });

          // Handle brand-new batches created inline during Purchase Entry
          if (isPurchase) {
            const newLinesByBatch = new Map<string, typeof matchedLines>();
            for (const li of matchedLines) {
              if (!handledBatchIds.has(li.batchId)) {
                const arr = newLinesByBatch.get(li.batchId) || [];
                arr.push(li);
                newLinesByBatch.set(li.batchId, arr);
              }
            }
            for (const [batchId, bLines] of newLinesByBatch.entries()) {
              if (updatedBatches.length >= 50) break;
              const first = bLines[0];
              const totalUnits = bLines.reduce((sum, li) => sum + li.qty + li.freeQty, 0);
              const refBatch = item.batches[0];
              const createdBatch: ItemBatch = {
                id: batchId,
                batchNo: (first.batchNo || 'NEW-BATCH').slice(0, 64),
                expiryDate: first.expiryDate || addOneYearISO(newInvoice.date),
                mrp: first.mrp || refBatch?.mrp || first.rate,
                saleRate: refBatch?.saleRate || first.mrp || first.rate,
                purchaseRate: first.rate,
                stockQty: Math.round(totalUnits * 1000) / 1000,
              };
              updatedBatches.push(createdBatch);

              const smId = makeSafeId('sm');
              tx.set(
                doc(db, 'shops', activeShopId, 'stockMovements', smId),
                stripUndefined({
                  id: smId,
                  shopId: activeShopId,
                  date: newInvoice.date,
                  itemId: item.id,
                  itemName: item.name.slice(0, 200),
                  batchId: createdBatch.id,
                  batchNo: createdBatch.batchNo,
                  type: 'PURCHASE',
                  qtyDelta: totalUnits,
                  refNo: newInvoice.invoiceNo,
                  notes: `New batch purchase (${bLines
                    .map((l) => (l.freeQty > 0 ? `${l.qty}+${l.freeQty} Free` : `${l.qty} ${l.unit}`))
                    .join(', ')})`.slice(0, 200),
                })
              );
            }
          }

          tx.update(doc(db, 'shops', activeShopId, 'items', itemId), {
            batches: updatedBatches,
            updatedAt: newInvoice.date,
          });
        }

        tx.update(
          shopRef,
          isPurchase
            ? { nextPurchaseSeq: seq + 1, updatedAt: serverTimestamp() }
            : { nextSaleSeq: seq + 1, updatedAt: serverTimestamp() }
        );

        return newInvoice;
      });

      const typeLabel =
        committedInvoice.type === 'SALE'
          ? 'Sales'
          : committedInvoice.type === 'RETURN'
            ? 'Credit Note'
            : 'Purchase';
      await recordAudit({
        action: 'CREATE',
        entityType: 'INVOICE',
        entityId: invoiceId,
        entityName: committedInvoice.invoiceNo,
        summary: `Created ${typeLabel} ${committedInvoice.invoiceNo} for ${committedInvoice.partyName} · ₹${committedInvoice.grandTotal}`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `shops/${activeShopId}/invoices/${invoiceId}`
      );
    }

    return committedInvoice!;
  };

  const updateInvoice = async (
    invoiceId: string,
    draft: Omit<Invoice, 'id' | 'shopId' | 'invoiceNo' | 'createdAt' | 'createdByUid'>
  ): Promise<Invoice> => {
    if (!activeShopId || !user) {
      throw new Error('Not signed into a shop session.');
    }
    const invRef = doc(db, 'shops', activeShopId, 'invoices', invoiceId);
    const matchingOldMovements = stockMovements.filter((sm) => {
      const target = invoices.find((inv) => inv.id === invoiceId);
      return target && sm.refNo === target.invoiceNo;
    });

    let committedInvoice: Invoice | null = null;

    try {
      committedInvoice = await runTransaction(db, async (tx) => {
        // 1. All reads first
        const invSnap = await tx.get(invRef);
        if (!invSnap.exists()) {
          throw new Error('Invoice not found.');
        }
        const existingInv = invSnap.data() as Invoice;

        const allItemIds = Array.from(
          new Set([
            ...existingInv.items.map((li) => li.itemId),
            ...draft.items.map((li) => li.itemId),
          ])
        );

        const itemDocs = new Map<string, Item>();
        for (const itemId of allItemIds) {
          const itemSnap = await tx.get(doc(db, 'shops', activeShopId, 'items', itemId));
          if (itemSnap.exists()) {
            itemDocs.set(itemId, itemSnap.data() as Item);
          }
        }

        const updatedInvoice: Invoice = stripUndefined({
          ...draft,
          id: existingInv.id,
          shopId: activeShopId,
          invoiceNo: existingInv.invoiceNo,
          type: existingInv.type,
          createdAt: existingInv.createdAt,
          createdByUid: existingInv.createdByUid,
        });

        // 2. Replace invoice doc
        tx.set(invRef, updatedInvoice);

        // 3. Remove old stockMovements matching this invoiceNo
        for (const sm of matchingOldMovements) {
          tx.delete(doc(db, 'shops', activeShopId, 'stockMovements', sm.id));
        }

        // 4. Compute stock delta (newDelta - oldDelta) per item/batch
        const isPurchase = existingInv.type === 'PURCHASE';
        const isSale = existingInv.type === 'SALE';

        for (const [itemId, item] of itemDocs.entries()) {
          const oldLines = existingInv.items.filter((li) => li.itemId === itemId);
          const newLines = updatedInvoice.items.filter((li) => li.itemId === itemId);
          if (oldLines.length === 0 && newLines.length === 0) continue;

          const handledBatchIds = new Set<string>();
          const updatedBatches: ItemBatch[] = item.batches.map((b) => {
            const oldBatchUnits = oldLines
              .filter((li) => li.batchId === b.id)
              .reduce((s, l) => s + l.qty + l.freeQty, 0);
            const newBatchLines = newLines.filter((li) => li.batchId === b.id);
            const newBatchUnits = newBatchLines.reduce((s, l) => s + l.qty + l.freeQty, 0);

            if (oldBatchUnits === 0 && newBatchUnits === 0) return b;
            handledBatchIds.add(b.id);

            const oldAppliedDelta = isSale ? -oldBatchUnits : oldBatchUnits;
            const newTargetDelta = isSale ? -newBatchUnits : newBatchUnits;
            const netChange = newTargetDelta - oldAppliedDelta;

            if (newBatchLines.length > 0) {
              const smId = makeSafeId('sm');
              tx.set(
                doc(db, 'shops', activeShopId, 'stockMovements', smId),
                stripUndefined({
                  id: smId,
                  shopId: activeShopId,
                  date: updatedInvoice.date,
                  itemId: item.id,
                  itemName: item.name.slice(0, 200),
                  batchId: b.id,
                  batchNo: b.batchNo.slice(0, 64),
                  type: existingInv.type,
                  qtyDelta: newTargetDelta,
                  refNo: updatedInvoice.invoiceNo,
                  notes: newBatchLines
                    .map((l) => (l.freeQty > 0 ? `${l.qty}+${l.freeQty} Free` : `${l.qty} ${l.unit}`))
                    .join(', ')
                    .slice(0, 200),
                })
              );
            }

            const nextQty = Math.round((b.stockQty + netChange) * 1000) / 1000;
            return {
              ...b,
              stockQty: Math.max(0, nextQty),
              purchaseRate: isPurchase && newBatchLines.length > 0 ? newBatchLines[0].rate : b.purchaseRate,
            };
          });

          // Handle any brand-new batches created during PURCHASE edit
          if (isPurchase) {
            const newLinesByBatch = new Map<string, typeof newLines>();
            for (const li of newLines) {
              if (!handledBatchIds.has(li.batchId)) {
                const arr = newLinesByBatch.get(li.batchId) || [];
                arr.push(li);
                newLinesByBatch.set(li.batchId, arr);
              }
            }
            for (const [batchId, bLines] of newLinesByBatch.entries()) {
              if (updatedBatches.length >= 50) break;
              const first = bLines[0];
              const totalUnits = bLines.reduce((sum, li) => sum + li.qty + li.freeQty, 0);
              const refBatch = item.batches[0];
              const createdBatch: ItemBatch = {
                id: batchId,
                batchNo: (first.batchNo || 'NEW-BATCH').slice(0, 64),
                expiryDate: first.expiryDate || addOneYearISO(updatedInvoice.date),
                mrp: first.mrp || refBatch?.mrp || first.rate,
                saleRate: refBatch?.saleRate || first.mrp || first.rate,
                purchaseRate: first.rate,
                stockQty: Math.round(totalUnits * 1000) / 1000,
              };
              updatedBatches.push(createdBatch);

              const smId = makeSafeId('sm');
              tx.set(
                doc(db, 'shops', activeShopId, 'stockMovements', smId),
                stripUndefined({
                  id: smId,
                  shopId: activeShopId,
                  date: updatedInvoice.date,
                  itemId: item.id,
                  itemName: item.name.slice(0, 200),
                  batchId: createdBatch.id,
                  batchNo: createdBatch.batchNo,
                  type: 'PURCHASE',
                  qtyDelta: totalUnits,
                  refNo: updatedInvoice.invoiceNo,
                  notes: `Edited purchase (${bLines
                    .map((l) => (l.freeQty > 0 ? `${l.qty}+${l.freeQty} Free` : `${l.qty} ${l.unit}`))
                    .join(', ')})`.slice(0, 200),
                })
              );
            }
          }

          tx.update(doc(db, 'shops', activeShopId, 'items', itemId), {
            batches: updatedBatches,
            updatedAt: updatedInvoice.date,
          });
        }

        return updatedInvoice;
      });

      await recordAudit({
        action: 'UPDATE',
        entityType: 'INVOICE',
        entityId: invoiceId,
        entityName: committedInvoice.invoiceNo,
        summary: `Edited ${committedInvoice.type} ${committedInvoice.invoiceNo} for ${committedInvoice.partyName} · ₹${committedInvoice.grandTotal}`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `shops/${activeShopId}/invoices/${invoiceId}`
      );
    }

    return committedInvoice!;
  };

  const deleteInvoice = async (invoiceId: string) => {
    if (!activeShopId) return;
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target) return;

    const batch = writeBatch(db);
    batch.delete(doc(db, 'shops', activeShopId, 'invoices', invoiceId));

    for (const item of items) {
      const matchedLines = target.items.filter((li) => li.itemId === item.id);
      if (matchedLines.length === 0) continue;
      const nextBatches = item.batches.map((b) => {
        const batchLines = matchedLines.filter((li) => li.batchId === b.id);
        if (batchLines.length === 0) return b;
        const totalUnits = batchLines.reduce((s, li) => s + li.qty + li.freeQty, 0);
        // SALE removed stock -> reverse adds stock; PURCHASE or RETURN added stock -> reverse subtracts stock
        const reverseDelta = target.type === 'SALE' ? totalUnits : -totalUnits;
        const nextQty = Math.round((b.stockQty + reverseDelta) * 1000) / 1000;
        return { ...b, stockQty: Math.max(0, nextQty) };
      });
      batch.update(doc(db, 'shops', activeShopId, 'items', item.id), {
        batches: nextBatches,
        updatedAt: getTodayISO(),
      });
    }

    for (const sm of stockMovements) {
      if (sm.refNo === target.invoiceNo) {
        batch.delete(doc(db, 'shops', activeShopId, 'stockMovements', sm.id));
      }
    }

    try {
      await batch.commit();
      await recordAudit({
        action: 'DELETE',
        entityType: 'INVOICE',
        entityId: invoiceId,
        entityName: target.invoiceNo,
        summary: `Deleted ${target.type} ${target.invoiceNo} (${target.partyName}, ₹${target.grandTotal}) and reversed stock`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.DELETE,
        `shops/${activeShopId}/invoices/${invoiceId}`
      );
    }
  };

  const addPayment = async (
    draft: Omit<LedgerPayment, 'id' | 'shopId' | 'voucherNo' | 'createdAt' | 'createdByUid'>
  ): Promise<LedgerPayment> => {
    if (!activeShopId || !user) {
      throw new Error('Not signed into a shop session.');
    }
    const paymentId = makeSafeId('pay');
    const shopRef = doc(db, 'shops', activeShopId);

    let committedPayment: LedgerPayment | null = null;

    try {
      committedPayment = await runTransaction(db, async (tx) => {
        const shopSnap = await tx.get(shopRef);
        if (!shopSnap.exists()) {
          throw new Error('Shop record not found.');
        }
        const shopData = shopSnap.data() as BusinessProfile;
        const seq = shopData.nextVoucherSeq || 1;
        const prefix = draft.direction === 'RECEIPT' ? 'RCPT-' : 'PMT-';
        const voucherNo = `${prefix}${String(seq).padStart(4, '0')}`;

        const payment: LedgerPayment = stripUndefined({
          ...draft,
          id: paymentId,
          shopId: activeShopId,
          voucherNo,
          createdAt: new Date().toISOString(),
          createdByUid: user.uid,
        });

        tx.set(doc(db, 'shops', activeShopId, 'payments', paymentId), payment);
        tx.update(shopRef, {
          nextVoucherSeq: seq + 1,
          updatedAt: serverTimestamp(),
        });
        return payment;
      });

      await recordAudit({
        action: 'CREATE',
        entityType: 'PAYMENT',
        entityId: paymentId,
        entityName: committedPayment.voucherNo,
        summary: `Recorded ${draft.direction} ${committedPayment.voucherNo} for ${draft.partyName} · ₹${draft.amount} (${draft.mode})`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `shops/${activeShopId}/payments/${paymentId}`
      );
    }

    return committedPayment!;
  };

  const updatePayment = async (
    paymentId: string,
    draft: Omit<LedgerPayment, 'id' | 'shopId' | 'voucherNo' | 'createdAt' | 'createdByUid'>
  ): Promise<LedgerPayment> => {
    if (!activeShopId || !user) {
      throw new Error('Not signed into a shop session.');
    }
    const existingPmt = payments.find((p) => p.id === paymentId);
    if (!existingPmt) {
      throw new Error('Payment voucher not found.');
    }

    const updatedPayment: LedgerPayment = stripUndefined({
      ...draft,
      id: existingPmt.id,
      shopId: activeShopId,
      voucherNo: existingPmt.voucherNo,
      createdAt: existingPmt.createdAt,
      createdByUid: existingPmt.createdByUid,
    });

    const path = `shops/${activeShopId}/payments/${paymentId}`;
    try {
      await setDoc(doc(db, 'shops', activeShopId, 'payments', paymentId), updatedPayment);
      await recordAudit({
        action: 'UPDATE',
        entityType: 'PAYMENT',
        entityId: paymentId,
        entityName: updatedPayment.voucherNo,
        summary: `Updated ${updatedPayment.direction} ${updatedPayment.voucherNo} for ${updatedPayment.partyName} · ₹${updatedPayment.amount} (${updatedPayment.mode})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    return updatedPayment;
  };

  const deletePayment = async (paymentId: string) => {
    if (!activeShopId) return;
    const target = payments.find((p) => p.id === paymentId);
    const path = `shops/${activeShopId}/payments/${paymentId}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'payments', paymentId));
      await recordAudit({
        action: 'DELETE',
        entityType: 'PAYMENT',
        entityId: paymentId,
        entityName: target?.voucherNo || paymentId,
        summary: `Deleted voucher ${target?.voucherNo || paymentId} (${target?.partyName || ''}, ₹${
          target?.amount || 0
        })`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const saveParkedBill = async (billInput: Omit<ParkedBill, 'shopId' | 'updatedByUid'>) => {
    if (!activeShopId || !user) return;
    const path = `shops/${activeShopId}/parkedBills/${billInput.id}`;
    try {
      await setDoc(
        doc(db, 'shops', activeShopId, 'parkedBills', billInput.id),
        stripUndefined({
          ...billInput,
          shopId: activeShopId,
          updatedByUid: user.uid,
          updatedAt: serverTimestamp(),
        })
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const deleteParkedBill = async (billId: string) => {
    if (!activeShopId) return;
    const path = `shops/${activeShopId}/parkedBills/${billId}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'parkedBills', billId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const updateBusiness = async (patch: Partial<BusinessProfile>) => {
    if (!activeShopId) return;
    const path = `shops/${activeShopId}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId), {
        ...stripUndefined(patch as Record<string, unknown>),
        updatedAt: serverTimestamp(),
      });
      await recordAudit({
        action: 'UPDATE',
        entityType: 'SETTINGS',
        entityId: activeShopId,
        entityName: patch.companyName || business.companyName,
        summary: `Updated shop business / GST / backup settings`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const inviteStaff = async (email: string, displayName: string, role: UserRole) => {
    if (!activeShopId || !user) return;
    const cleanEmail = email.trim().toLowerCase();
    const inviteId = makeInviteId(activeShopId, cleanEmail);
    const path = `shopInvites/${inviteId}`;
    try {
      await setDoc(doc(db, 'shopInvites', inviteId), {
        id: inviteId,
        shopId: activeShopId,
        shopName: business.companyName,
        email: cleanEmail,
        displayName: (displayName.trim() || cleanEmail).slice(0, 120),
        role,
        invitedByUid: user.uid,
        createdAt: serverTimestamp(),
      });
      await recordAudit({
        action: 'CREATE',
        entityType: 'MEMBER',
        entityId: inviteId,
        entityName: cleanEmail,
        summary: `Invited ${cleanEmail} as ${role}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const updateInvite = async (inviteId: string, displayName: string, role: UserRole) => {
    const target = invites.find((i) => i.id === inviteId);
    const path = `shopInvites/${inviteId}`;
    try {
      await updateDoc(doc(db, 'shopInvites', inviteId), {
        displayName: (displayName.trim() || target?.email || 'Staff').slice(0, 120),
        role,
        shopName: business.companyName,
      });
      await recordAudit({
        action: 'UPDATE',
        entityType: 'MEMBER',
        entityId: inviteId,
        entityName: target?.email || inviteId,
        summary: `Updated invite for ${target?.email || inviteId} (${role})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const revokeInvite = async (inviteId: string) => {
    const target = invites.find((i) => i.id === inviteId);
    try {
      await deleteDoc(doc(db, 'shopInvites', inviteId));
      await recordAudit({
        action: 'DELETE',
        entityType: 'MEMBER',
        entityId: inviteId,
        entityName: target?.email || inviteId,
        summary: `Revoked staff invite for ${target?.email || inviteId}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `shopInvites/${inviteId}`);
    }
  };

  const updateMemberRole = async (uid: string, role: UserRole) => {
    if (!activeShopId) return;
    const target = members.find((m) => m.uid === uid);
    const path = `shops/${activeShopId}/members/${uid}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'members', uid), {
        role,
        updatedAt: serverTimestamp(),
      });
      await recordAudit({
        action: 'UPDATE',
        entityType: 'MEMBER',
        entityId: uid,
        entityName: target?.email || uid,
        summary: `Changed role for ${target?.displayName || uid} to ${role}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const updateMemberProfile = async (
    uid: string,
    patch: { displayName: string; role: UserRole; status: 'active' | 'disabled' }
  ) => {
    if (!activeShopId) return;
    const target = members.find((m) => m.uid === uid);
    const path = `shops/${activeShopId}/members/${uid}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'members', uid), {
        displayName: patch.displayName.trim().slice(0, 120) || target?.displayName || 'Staff',
        role: patch.role,
        status: patch.status,
        updatedAt: serverTimestamp(),
      });
      await recordAudit({
        action: 'UPDATE',
        entityType: 'MEMBER',
        entityId: uid,
        entityName: target?.email || uid,
        summary: `Updated staff "${patch.displayName}" (${patch.role}, ${patch.status})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const toggleMemberStatus = async (uid: string, status: 'active' | 'disabled') => {
    if (!activeShopId) return;
    const target = members.find((m) => m.uid === uid);
    const path = `shops/${activeShopId}/members/${uid}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'members', uid), {
        status,
        updatedAt: serverTimestamp(),
      });
      await recordAudit({
        action: 'UPDATE',
        entityType: 'MEMBER',
        entityId: uid,
        entityName: target?.email || uid,
        summary: `Set staff status for ${target?.displayName || uid} to ${status}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const deleteMember = async (uid: string) => {
    if (!activeShopId) return;
    const target = members.find((m) => m.uid === uid);
    const path = `shops/${activeShopId}/members/${uid}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'members', uid));
      await recordAudit({
        action: 'DELETE',
        entityType: 'MEMBER',
        entityId: uid,
        entityName: target?.email || uid,
        summary: `Removed staff member "${target?.displayName || uid}" (${target?.email || ''})`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const createBackup = useCallback(
    async (trigger: 'AUTO' | 'MANUAL'): Promise<ShopBackup> => {
      if (!activeShopId || !user || !member) {
        throw new Error('Unauthorized backup call');
      }
      const backupId = makeSafeId('bk');
      const nowIso = new Date().toISOString();
      const backupDoc: ShopBackup = {
        id: backupId,
        shopId: activeShopId,
        trigger,
        createdByUid: user.uid,
        createdByName: (member.displayName || user.email || 'Admin').slice(0, 120),
        itemCount: items.length,
        partyCount: parties.length,
        invoiceCount: invoices.length,
        snapshot: {
          items,
          parties,
          invoices,
          payments,
          stockMovements,
          businessMeta: {
            nextSaleSeq: business.nextSaleSeq,
            nextPurchaseSeq: business.nextPurchaseSeq,
            nextVoucherSeq: business.nextVoucherSeq,
          },
        },
        createdAt: serverTimestamp(),
      };

      // Guard against Firestore 1 MiB document size cap
      const estimatedBytes = new Blob([JSON.stringify(backupDoc)]).size;
      if (estimatedBytes > 920000) {
        throw new Error(
          'Shop snapshot is over 900 KB for cloud backup storage. Please use "Export JSON" to download a full archive.'
        );
      }

      const path = `shops/${activeShopId}/backups/${backupId}`;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'shops', activeShopId, 'backups', backupId), backupDoc);
        batch.update(doc(db, 'shops', activeShopId), {
          lastBackupAt: nowIso,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        await recordAudit({
          action: 'BACKUP',
          entityType: 'BACKUP',
          entityId: backupId,
          entityName: `${trigger} Backup`,
          summary: `Created ${trigger.toLowerCase()} cloud backup (${items.length} items, ${parties.length} parties, ${invoices.length} invoices)`,
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }

      return backupDoc;
    },
    [
      activeShopId,
      user,
      member,
      items,
      parties,
      invoices,
      payments,
      stockMovements,
      business.nextSaleSeq,
      business.nextPurchaseSeq,
      business.nextVoucherSeq,
      recordAudit,
    ]
  );

  // Automated Scheduled Backup Monitor (0 means Manual Only!)
  useEffect(() => {
    if (!activeShopId || !isAdmin || loadingShop || !business.id) return;
    const hours = business.backupScheduleHours ?? 24;
    if (hours <= 0) return;

    const hasData = items.length > 0 || parties.length > 0 || invoices.length > 0;
    if (!hasData) return;

    const lastMs = business.lastBackupAt ? new Date(business.lastBackupAt).getTime() : 0;
    const dueMs = hours * 60 * 60 * 1000;
    if (!lastMs || Date.now() - lastMs >= dueMs) {
      createBackup('AUTO').catch(() => {
        // ignore silent background backup error
      });
    }
  }, [
    activeShopId,
    isAdmin,
    loadingShop,
    business.id,
    business.backupScheduleHours,
    business.lastBackupAt,
    items.length,
    parties.length,
    invoices.length,
    createBackup,
  ]);

  const restoreBackup = async (backup: ShopBackup) => {
    if (!activeShopId) return;
    try {
      type BatchOp =
        | { kind: 'delete'; ref: ReturnType<typeof doc> }
        | { kind: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
        | { kind: 'update'; ref: ReturnType<typeof doc>; data: Record<string, unknown> };

      const ops: BatchOp[] = [];
      const collectionsToClear = [
        { name: 'items', current: items.map((i) => i.id) },
        { name: 'parties', current: parties.map((p) => p.id) },
        { name: 'invoices', current: invoices.map((inv) => inv.id) },
        { name: 'payments', current: payments.map((p) => p.id) },
        { name: 'stockMovements', current: stockMovements.map((s) => s.id) },
      ];

      for (const col of collectionsToClear) {
        for (const id of col.current) {
          ops.push({ kind: 'delete', ref: doc(db, 'shops', activeShopId, col.name, id) });
        }
      }

      for (const it of backup.snapshot.items) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'shops', activeShopId, 'items', it.id),
          data: stripUndefined({ ...it, shopId: activeShopId }),
        });
      }
      for (const pt of backup.snapshot.parties) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'shops', activeShopId, 'parties', pt.id),
          data: stripUndefined({ ...pt, shopId: activeShopId }),
        });
      }
      for (const inv of backup.snapshot.invoices) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'shops', activeShopId, 'invoices', inv.id),
          data: stripUndefined({ ...inv, shopId: activeShopId }),
        });
      }
      for (const pmt of backup.snapshot.payments) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'shops', activeShopId, 'payments', pmt.id),
          data: stripUndefined({ ...pmt, shopId: activeShopId }),
        });
      }
      for (const sm of backup.snapshot.stockMovements) {
        ops.push({
          kind: 'set',
          ref: doc(db, 'shops', activeShopId, 'stockMovements', sm.id),
          data: stripUndefined({ ...sm, shopId: activeShopId }),
        });
      }

      ops.push({
        kind: 'update',
        ref: doc(db, 'shops', activeShopId),
        data: {
          nextSaleSeq: backup.snapshot.businessMeta.nextSaleSeq || 1,
          nextPurchaseSeq: backup.snapshot.businessMeta.nextPurchaseSeq || 1,
          nextVoucherSeq: backup.snapshot.businessMeta.nextVoucherSeq || 1,
          updatedAt: serverTimestamp(),
        },
      });

      // Commit in chunks of 400 ops (safely below Firestore's 500-op batch ceiling)
      for (let i = 0; i < ops.length; i += 400) {
        const chunk = ops.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const op of chunk) {
          if (op.kind === 'delete') batch.delete(op.ref);
          else if (op.kind === 'set') batch.set(op.ref, op.data);
          else batch.update(op.ref, op.data);
        }
        await batch.commit();
      }

      await recordAudit({
        action: 'RESTORE',
        entityType: 'BACKUP',
        entityId: backup.id,
        entityName: `${backup.trigger} Backup`,
        summary: `Restored shop data from backup (${backup.itemCount} items, ${backup.partyCount} parties, ${backup.invoiceCount} invoices)`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `shops/${activeShopId}/backups/${backup.id}`
      );
    }
  };

  const deleteBackup = async (backupId: string) => {
    if (!activeShopId) return;
    const path = `shops/${activeShopId}/backups/${backupId}`;
    try {
      await deleteDoc(doc(db, 'shops', activeShopId, 'backups', backupId));
      await recordAudit({
        action: 'DELETE',
        entityType: 'BACKUP',
        entityId: backupId,
        entityName: backupId,
        summary: `Deleted backup snapshot ${backupId}`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const partyBalances = useMemo(() => {
    const map: Record<string, PartyBalanceInfo> = {};
    for (const party of parties) {
      let net =
        party.openingBalanceType === 'Dr'
          ? party.openingBalance
          : -party.openingBalance;

      for (const inv of invoices) {
        if (inv.partyId !== party.id) continue;
        if (inv.type === 'SALE') {
          net += inv.grandTotal - inv.paidAmount;
        } else {
          // PURCHASE increases payable (Cr) and RETURN (Credit Note) reduces receivable (Cr)
          net -= inv.grandTotal - inv.paidAmount;
        }
      }

      for (const pmt of payments) {
        if (pmt.partyId !== party.id) continue;
        if (pmt.direction === 'RECEIPT') {
          net -= pmt.amount;
        } else {
          net += pmt.amount;
        }
      }

      const rounded = Math.round(net * 100) / 100;
      map[party.id] = {
        partyId: party.id,
        netSigned: rounded,
        amount: Math.abs(rounded),
        type: rounded >= 0 ? 'Dr' : 'Cr',
      };
    }
    return map;
  }, [parties, invoices, payments]);

  const { totalReceivables, totalPayables } = useMemo(() => {
    let rec = 0;
    let pay = 0;
    Object.values(partyBalances).forEach((b) => {
      if (b.netSigned > 0.01) rec += b.netSigned;
      else if (b.netSigned < -0.01) pay += Math.abs(b.netSigned);
    });
    return {
      totalReceivables: Math.round(rec * 100) / 100,
      totalPayables: Math.round(pay * 100) / 100,
    };
  }, [partyBalances]);

  const stockAlerts = useMemo(() => {
    const today = getTodayISO();
    const list: StockAlertItem[] = [];
    for (const item of items) {
      const totalStock = item.batches.reduce((s, b) => s + b.stockQty, 0);
      const isLowStock = totalStock <= item.minStock;
      let expiredBatches = 0;
      let expiringSoonBatches = 0;
      let nearestExpiry = '';

      for (const b of item.batches) {
        if (b.stockQty <= 0) continue;
        const st = getExpiryStatus(b.expiryDate, today);
        if (st.status === 'expired') expiredBatches++;
        else if (st.status === 'expiring_soon') expiringSoonBatches++;
        if (!nearestExpiry || b.expiryDate < nearestExpiry) {
          nearestExpiry = b.expiryDate;
        }
      }

      if (isLowStock || expiredBatches > 0 || expiringSoonBatches > 0) {
        list.push({
          item,
          totalStock,
          isLowStock,
          expiredBatches,
          expiringSoonBatches,
          nearestExpiry,
        });
      }
    }
    return list;
  }, [items]);

  const state: ERPState = {
    business,
    items,
    parties,
    invoices,
    payments,
    stockMovements,
    parkedBills,
    auditLogs,
    backups,
    members,
    invites,
  };

  return (
    <ERPContext.Provider
      value={{
        state,
        loadingShop,
        partyBalances,
        stockAlerts,
        totalReceivables,
        totalPayables,
        saveItem,
        deleteItem,
        adjustBatchStock,
        saveOrUpdateBatch,
        deleteBatch,
        addStockMovement,
        updateStockMovement,
        deleteStockMovement,
        saveParty,
        deleteParty,
        createInvoice,
        updateInvoice,
        deleteInvoice,
        addPayment,
        updatePayment,
        deletePayment,
        saveParkedBill,
        deleteParkedBill,
        updateBusiness,
        inviteStaff,
        updateInvite,
        revokeInvite,
        updateMemberRole,
        updateMemberProfile,
        toggleMemberStatus,
        deleteMember,
        createBackup,
        restoreBackup,
        deleteBackup,
      }}
    >
      {children}
    </ERPContext.Provider>
  );
};

export function useERP() {
  const ctx = useContext(ERPContext);
  if (!ctx) throw new Error('useERP must be used within ERPProvider');
  return ctx;
}
