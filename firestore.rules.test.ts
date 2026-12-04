/**
 * Dirty Dozen Security Rule Assertion Matrix for VyaparMarg Multi-Shop ERP.
 * All 12 adversarial payloads must evaluate to PERMISSION_DENIED under firestore.rules.
 */
export interface RuleTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: RuleTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated invoice read',
    operation: 'get',
    path: 'shops/shop_1/invoices/inv_1',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified email spoof on shop creation',
    operation: 'create',
    path: 'shops/shop_1',
    auth: { uid: 'u1', email: 'fake@example.com', email_verified: false },
    payload: { id: 'shop_1', ownerUid: 'u1', companyName: 'Test' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Cross-tenant party read',
    operation: 'get',
    path: 'shops/shop_2/parties/party_1',
    auth: { uid: 'shop1_admin', email: 'a@shop1.in', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cashier self-escalation to admin',
    operation: 'update',
    path: 'shops/shop_1/members/cashier_1',
    auth: { uid: 'cashier_1', email: 'c@shop1.in', email_verified: true },
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Shadow ghost field injection on item create',
    operation: 'create',
    path: 'shops/shop_1/items/item_1',
    auth: { uid: 'admin_1', email: 'a@shop1.in', email_verified: true },
    payload: { id: 'item_1', shopId: 'shop_1', isVerified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Invalid document ID poisoning',
    operation: 'create',
    path: 'shops/shop_1/items/bad$id..chars',
    auth: { uid: 'admin_1', email: 'a@shop1.in', email_verified: true },
    payload: { id: 'bad$id..chars', shopId: 'shop_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Audit log update/tampering by admin',
    operation: 'update',
    path: 'shops/shop_1/auditLogs/log_1',
    auth: { uid: 'admin_1', email: 'a@shop1.in', email_verified: true },
    payload: { summary: 'Altered' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Audit log actor impersonation',
    operation: 'create',
    path: 'shops/shop_1/auditLogs/log_2',
    auth: { uid: 'cashier_1', email: 'c@shop1.in', email_verified: true },
    payload: { id: 'log_2', shopId: 'shop_1', actorUid: 'admin_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Cashier deleting master item',
    operation: 'delete',
    path: 'shops/shop_1/items/item_1',
    auth: { uid: 'cashier_1', email: 'c@shop1.in', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Cashier deleting invoice',
    operation: 'delete',
    path: 'shops/shop_1/invoices/inv_1',
    auth: { uid: 'cashier_1', email: 'c@shop1.in', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Cashier accessing cloud backups',
    operation: 'get',
    path: 'shops/shop_1/backups/bk_1',
    auth: { uid: 'cashier_1', email: 'c@shop1.in', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Client-forged audit timestamp',
    operation: 'create',
    path: 'shops/shop_1/auditLogs/log_3',
    auth: { uid: 'admin_1', email: 'a@shop1.in', email_verified: true },
    payload: { id: 'log_3', shopId: 'shop_1', actorUid: 'admin_1', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
