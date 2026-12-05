export type GSTRate = 0 | 5 | 12 | 18 | 28;

export type TaxMode = 'CGST_SGST' | 'IGST';

export type UserRole = 'admin' | 'cashier';

export type NavTab =
  | 'dashboard'
  | 'billing'
  | 'items'
  | 'parties'
  | 'inventory'
  | 'khata'
  | 'gst_reports'
  | 'audit_logs'
  | 'staff_rbac'
  | 'backups'
  | 'settings';

export type PartyType = 'Customer' | 'Supplier' | 'Both';

export type BalanceType = 'Dr' | 'Cr';

export type PaymentMode = 'Cash' | 'UPI' | 'Credit' | 'Bank';

export type InvoiceType = 'SALE' | 'PURCHASE' | 'RETURN';

export type ShopCategory =
  | 'Kirana & Grocery'
  | 'Pharmacy & Medical'
  | 'Electronics & Electricals'
  | 'Hardware & Paints'
  | 'Garments & Footwear'
  | 'General Wholesale & Retail';

export interface BusinessProfile {
  id: string;
  ownerUid: string;
  companyName: string;
  shopCategory: ShopCategory | string;
  tagline: string;
  logoUrl?: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  address: string;
  phone: string;
  email: string;
  upiId: string;
  bankName: string;
  accountNo: string;
  ifsc: string;
  salePrefix: string;
  purchasePrefix: string;
  terms: string;
  nextSaleSeq: number;
  nextPurchaseSeq: number;
  nextVoucherSeq: number;
  backupScheduleHours: number;
  lastBackupAt?: string;
}

export interface ShopMember {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'disabled';
  addedByUid: string;
}

export interface ShopInvite {
  id: string;
  shopId: string;
  shopName: string;
  email: string;
  displayName: string;
  role: UserRole;
  invitedByUid: string;
}

export interface ItemBatch {
  id: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD
  stockQty: number;
  mrp: number;
  saleRate: number;
  purchaseRate: number;
}

export interface Item {
  id: string;
  shopId: string;
  name: string;
  barcode: string;
  hsn: string;
  category: string;
  unit: string;
  gstRate: GSTRate;
  minStock: number;
  defaultScheme?: string;
  imageUrl?: string;
  batches: ItemBatch[];
  updatedAt: string;
}

export interface Party {
  id: string;
  shopId: string;
  name: string;
  type: PartyType;
  mobile: string;
  gstin: string;
  stateCode: string;
  stateName: string;
  address: string;
  openingBalance: number;
  openingBalanceType: BalanceType;
  createdAt: string;
}

export interface InvoiceLineItem {
  id: string;
  itemId: string;
  itemName: string;
  hsn: string;
  unit: string;
  batchId: string;
  batchNo: string;
  expiryDate: string;
  mrp: number;
  qty: number;
  freeQty: number;
  rate: number;
  discountPct: number;
  gstRate: GSTRate;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface Invoice {
  id: string;
  shopId: string;
  invoiceNo: string;
  type: InvoiceType;
  date: string;
  createdAt: string;
  partyId: string;
  partyName: string;
  partyGstin: string;
  partyMobile: string;
  partyStateCode: string;
  partyStateName: string;
  taxMode: TaxMode;
  isTaxInclusive?: boolean;
  refInvoiceNo?: string;
  items: InvoiceLineItem[];
  subtotal: number;
  totalDiscount: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
  paymentMode: PaymentMode;
  paidAmount: number;
  balanceAmount: number;
  notes?: string;
  createdByUid: string;
}

export interface LedgerPayment {
  id: string;
  shopId: string;
  voucherNo: string;
  date: string;
  createdAt: string;
  partyId: string;
  partyName: string;
  direction: 'RECEIPT' | 'PAYMENT';
  mode: Exclude<PaymentMode, 'Credit'>;
  amount: number;
  referenceNo?: string;
  notes?: string;
  createdByUid: string;
}

export type StockMovementType = 'OPENING' | 'SALE' | 'PURCHASE' | 'ADJUSTMENT' | 'RETURN';

export interface StockMovement {
  id: string;
  shopId: string;
  date: string;
  itemId: string;
  itemName: string;
  batchId: string;
  batchNo: string;
  type: StockMovementType;
  qtyDelta: number;
  refNo: string;
  notes?: string;
}

export interface ParkedBill {
  id: string;
  shopId: string;
  label: string;
  billType: InvoiceType;
  partyId: string;
  billDate: string;
  paymentMode: PaymentMode;
  paidAmountInput: string;
  paidManuallyEdited: boolean;
  isTaxInclusive?: boolean;
  notes: string;
  items: InvoiceLineItem[];
  updatedByUid: string;
}

export type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'BACKUP' | 'RESTORE' | 'AUTH';

export interface AuditLog {
  id: string;
  shopId: string;
  actorUid: string;
  actorName: string;
  actorEmail: string;
  actorRole: UserRole;
  action: AuditAction;
  entityType: string;
  entityId: string;
  entityName: string;
  summary: string;
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface ShopBackup {
  id: string;
  shopId: string;
  trigger: 'AUTO' | 'MANUAL';
  createdByUid: string;
  createdByName: string;
  itemCount: number;
  partyCount: number;
  invoiceCount: number;
  snapshot: {
    items: Item[];
    parties: Party[];
    invoices: Invoice[];
    payments: LedgerPayment[];
    stockMovements: StockMovement[];
    businessMeta: {
      nextSaleSeq: number;
      nextPurchaseSeq: number;
      nextVoucherSeq: number;
    };
  };
  createdAt?: unknown;
  createdAtMs?: number;
}

export interface ERPState {
  business: BusinessProfile;
  items: Item[];
  parties: Party[];
  invoices: Invoice[];
  payments: LedgerPayment[];
  stockMovements: StockMovement[];
  parkedBills: ParkedBill[];
  auditLogs: AuditLog[];
  backups: ShopBackup[];
  members: ShopMember[];
  invites: ShopInvite[];
}
