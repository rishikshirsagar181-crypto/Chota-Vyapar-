import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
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
  saveParty: (party: Omit<Party, 'shopId'>) => Promise<void>;
  deleteParty: (partyId: string) => Promise<void>;
  createInvoice: (
    draft: Omit<Invoice, 'id' | 'shopId' | 'invoiceNo' | 'createdAt' | 'createdByUid'>
  ) => Promise<Invoice>;
  deleteInvoice: (invoiceId: string) => Promise<void>;
  addPayment: (
    draft: Omit<LedgerPayment, 'id' | 'shopId' | 'voucherNo' | 'createdAt' | 'createdByUid'>
  ) => Promise<LedgerPayment>;
  deletePayment: (paymentId: string) => Promise<void>;
  saveParkedBill: (bill: Omit<ParkedBill, 'shopId' | 'updatedByUid'>) => Promise<void>;
  deleteParkedBill: (billId: string) => Promise<void>;
  updateBusiness: (patch: Partial<BusinessProfile>) => Promise<void>;
  inviteStaff: (email: string, displayName: string, role: UserRole) => Promise<void>;
  revokeInvite: (inviteId: string) => Promise<void>;
  updateMemberRole: (uid: string, role: UserRole) => Promise<void>;
  toggleMemberStatus: (uid: string, status: 'active' | 'disabled') => Promise<void>;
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

    // Invoices
    unsubs.push(
      onSnapshot(
        query(collection(db, 'shops', activeShopId, 'invoices'), orderBy('createdAt', 'desc')),
        (snap) => setInvoices(snap.docs.map((d) => d.data() as Invoice)),
        (err) =>
          handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/invoices`)
      )
    );

    // Payments
    unsubs.push(
      onSnapshot(
        query(collection(db, 'shops', activeShopId, 'payments'), orderBy('createdAt', 'desc')),
        (snap) => setPayments(snap.docs.map((d) => d.data() as LedgerPayment)),
        (err) =>
          handleFirestoreError(err, OperationType.LIST, `shops/${activeShopId}/payments`)
      )
    );

    // Stock Movements
    unsubs.push(
      onSnapshot(
        collection(db, 'shops', activeShopId, 'stockMovements'),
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
            orderBy('createdAt', 'desc')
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
            orderBy('createdAt', 'desc')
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
      try {
        await setDoc(doc(db, 'shops', activeShopId, 'auditLogs', logId), {
          id: logId,
          shopId: activeShopId,
          actorUid: user.uid,
          actorName: member.displayName || user.displayName || user.email || 'User',
          actorEmail: (user.email || '').toLowerCase(),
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
              itemName: fullItem.name,
              batchId: b.id,
              batchNo: b.batchNo,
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
      return { ...b, stockQty: Math.max(0, b.stockQty + deltaQty) };
    });

    const path = `shops/${activeShopId}/items/${itemId}`;
    try {
      await updateDoc(doc(db, 'shops', activeShopId, 'items', itemId), {
        batches: nextBatches,
        updatedAt: getTodayISO(),
      });
      const smId = makeSafeId('sm');
      await setDoc(doc(db, 'shops', activeShopId, 'stockMovements', smId), stripUndefined({
        id: smId,
        shopId: activeShopId,
        date: getTodayISO(),
        itemId,
        itemName: item.name,
        batchId,
        batchNo: targetBatchNo,
        type: 'ADJUSTMENT',
        qtyDelta: deltaQty,
        refNo: 'ADJ',
        notes: notes || 'Manual stock adjustment',
      }));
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
    const isSale = draft.type === 'SALE';
    const seq = isSale ? business.nextSaleSeq : business.nextPurchaseSeq;
    const prefix = isSale ? business.salePrefix || 'INV-' : business.purchasePrefix || 'PUR-';
    const invoiceNo = `${prefix}${String(seq).padStart(4, '0')}`;
    const invoiceId = makeSafeId('inv');

    const newInvoice: Invoice = stripUndefined({
      ...draft,
      id: invoiceId,
      shopId: activeShopId,
      invoiceNo,
      createdAt: new Date().toISOString(),
      createdByUid: user.uid,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'shops', activeShopId, 'invoices', invoiceId), newInvoice);

    // Update batch stock quantities & record movements
    for (const item of items) {
      const matchedLines = newInvoice.items.filter((li) => li.itemId === item.id);
      if (matchedLines.length === 0) continue;

      const nextBatches = item.batches.map((b) => {
        const batchLines = matchedLines.filter((li) => li.batchId === b.id);
        if (batchLines.length === 0) return b;
        const totalUnits = batchLines.reduce((sum, li) => sum + li.qty + li.freeQty, 0);
        const delta = isSale ? -totalUnits : totalUnits;

        const smId = makeSafeId('sm');
        batch.set(
          doc(db, 'shops', activeShopId, 'stockMovements', smId),
          stripUndefined({
            id: smId,
            shopId: activeShopId,
            date: newInvoice.date,
            itemId: item.id,
            itemName: item.name,
            batchId: b.id,
            batchNo: b.batchNo,
            type: isSale ? 'SALE' : 'PURCHASE',
            qtyDelta: delta,
            refNo: newInvoice.invoiceNo,
            notes: batchLines
              .map((l) => (l.freeQty > 0 ? `${l.qty}+${l.freeQty} Free` : `${l.qty} ${l.unit}`))
              .join(', '),
          })
        );

        return {
          ...b,
          stockQty: Math.max(0, b.stockQty + delta),
          purchaseRate: !isSale ? batchLines[0].rate : b.purchaseRate,
        };
      });

      batch.update(doc(db, 'shops', activeShopId, 'items', item.id), {
        batches: nextBatches,
        updatedAt: newInvoice.date,
      });
    }

    // Increment invoice sequence on shop document
    batch.update(
      doc(db, 'shops', activeShopId),
      isSale
        ? { nextSaleSeq: seq + 1, updatedAt: serverTimestamp() }
        : { nextPurchaseSeq: seq + 1, updatedAt: serverTimestamp() }
    );

    try {
      await batch.commit();
      await recordAudit({
        action: 'CREATE',
        entityType: 'INVOICE',
        entityId: invoiceId,
        entityName: invoiceNo,
        summary: `Created ${isSale ? 'Sales' : 'Purchase'} ${invoiceNo} for ${
          newInvoice.partyName
        } · ₹${newInvoice.grandTotal}`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `shops/${activeShopId}/invoices/${invoiceId}`
      );
    }

    return newInvoice;
  };

  const deleteInvoice = async (invoiceId: string) => {
    if (!activeShopId) return;
    const target = invoices.find((i) => i.id === invoiceId);
    if (!target) return;
    const isSale = target.type === 'SALE';

    const batch = writeBatch(db);
    batch.delete(doc(db, 'shops', activeShopId, 'invoices', invoiceId));

    for (const item of items) {
      const matchedLines = target.items.filter((li) => li.itemId === item.id);
      if (matchedLines.length === 0) continue;
      const nextBatches = item.batches.map((b) => {
        const batchLines = matchedLines.filter((li) => li.batchId === b.id);
        if (batchLines.length === 0) return b;
        const totalUnits = batchLines.reduce((s, li) => s + li.qty + li.freeQty, 0);
        const reverseDelta = isSale ? totalUnits : -totalUnits;
        return { ...b, stockQty: Math.max(0, b.stockQty + reverseDelta) };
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
    const prefix = draft.direction === 'RECEIPT' ? 'RCPT-' : 'PMT-';
    const seq = business.nextVoucherSeq || 1;
    const voucherNo = `${prefix}${String(seq).padStart(4, '0')}`;
    const paymentId = makeSafeId('pay');

    const payment: LedgerPayment = stripUndefined({
      ...draft,
      id: paymentId,
      shopId: activeShopId,
      voucherNo,
      createdAt: new Date().toISOString(),
      createdByUid: user.uid,
    });

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'shops', activeShopId, 'payments', paymentId), payment);
      batch.update(doc(db, 'shops', activeShopId), {
        nextVoucherSeq: seq + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await recordAudit({
        action: 'CREATE',
        entityType: 'PAYMENT',
        entityId: paymentId,
        entityName: voucherNo,
        summary: `Recorded ${draft.direction} ${voucherNo} for ${draft.partyName} · ₹${draft.amount} (${draft.mode})`,
      });
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `shops/${activeShopId}/payments/${paymentId}`
      );
    }

    return payment;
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
      await setDoc(doc(db, 'shops', activeShopId, 'parkedBills', billInput.id), {
        ...billInput,
        shopId: activeShopId,
        updatedByUid: user.uid,
        updatedAt: serverTimestamp(),
      });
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
        displayName: displayName.trim() || cleanEmail,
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
        createdByName: member.displayName || user.email || 'Admin',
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

  // Automated Scheduled Backup Monitor (runs for Shop Admins when schedule interval elapses)
  useEffect(() => {
    if (!activeShopId || !isAdmin || loadingShop || !business.id) return;
    const hours = business.backupScheduleHours || 24;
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
      // Clear current items/parties/invoices/payments/movements and restore snapshot
      const collectionsToClear = [
        { name: 'items', current: items.map((i) => i.id) },
        { name: 'parties', current: parties.map((p) => p.id) },
        { name: 'invoices', current: invoices.map((inv) => inv.id) },
        { name: 'payments', current: payments.map((p) => p.id) },
        { name: 'stockMovements', current: stockMovements.map((s) => s.id) },
      ];

      const batch = writeBatch(db);
      for (const col of collectionsToClear) {
        for (const id of col.current) {
          batch.delete(doc(db, 'shops', activeShopId, col.name, id));
        }
      }

      for (const it of backup.snapshot.items) {
        batch.set(doc(db, 'shops', activeShopId, 'items', it.id), stripUndefined({ ...it, shopId: activeShopId }));
      }
      for (const pt of backup.snapshot.parties) {
        batch.set(doc(db, 'shops', activeShopId, 'parties', pt.id), stripUndefined({ ...pt, shopId: activeShopId }));
      }
      for (const inv of backup.snapshot.invoices) {
        batch.set(doc(db, 'shops', activeShopId, 'invoices', inv.id), stripUndefined({ ...inv, shopId: activeShopId }));
      }
      for (const pmt of backup.snapshot.payments) {
        batch.set(doc(db, 'shops', activeShopId, 'payments', pmt.id), stripUndefined({ ...pmt, shopId: activeShopId }));
      }
      for (const sm of backup.snapshot.stockMovements) {
        batch.set(doc(db, 'shops', activeShopId, 'stockMovements', sm.id), stripUndefined({ ...sm, shopId: activeShopId }));
      }

      batch.update(doc(db, 'shops', activeShopId), {
        nextSaleSeq: backup.snapshot.businessMeta.nextSaleSeq || 1,
        nextPurchaseSeq: backup.snapshot.businessMeta.nextPurchaseSeq || 1,
        nextVoucherSeq: backup.snapshot.businessMeta.nextVoucherSeq || 1,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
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
        saveParty,
        deleteParty,
        createInvoice,
        deleteInvoice,
        addPayment,
        deletePayment,
        saveParkedBill,
        deleteParkedBill,
        updateBusiness,
        inviteStaff,
        revokeInvite,
        updateMemberRole,
        toggleMemberStatus,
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
