# Security Specification & Dirty Dozen Threat Model

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every shop resource (`/shops/{shopId}/...`) is accessible only to verified, active members of that `shopId` (`/shops/{shopId}/members/{request.auth.uid}`).
2. **Non-Escalatable RBAC**: Only the original `ownerUid` on `/shops/{shopId}` or an existing active `admin` can create/update member roles. A `cashier` cannot modify their own role, delete invoices, edit item prices/master records, edit party records, view audit logs, or alter shop settings/backups.
3. **Immutable Audit Trail**: Every document in `/shops/{shopId}/auditLogs/{logId}` must have `actorUid == request.auth.uid` and `createdAt == request.time`. `update` and `delete` are permanently denied (`if false`).
4. **Strict Payload Boundaries**: Every string has `.size()` caps, every list has `.size()` caps (`batches <= 50`, `items <= 100`), every document ID matches `^[a-zA-Z0-9_-]+$`, and `request.auth.token.email_verified == true` is required for all writes.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: Read `/shops/shop_1/invoices/inv_1` with `auth = null`.
2. **Unverified Email Spoof**: Write `/shops/shop_1` with `email_verified: false`.
3. **Cross-Tenant Read**: User of `shop_1` reads `/shops/shop_2/parties/p_1`.
4. **Self-Admin Privilege Escalation**: Cashier updates `/shops/shop_1/members/{cashierUid}` setting `role: 'admin'`.
5. **Shadow Ghost Field Injection**: Create item with extra undocumented field `isVerified: true` (blocked by `keys().hasOnly(...)`).
6. **ID Poisoning Attack**: Create `/shops/shop_1/items/bad$id..with..chars` (blocked by `isValidId()`).
7. **Audit Log Tampering**: Admin attempts `update` or `delete` on `/shops/shop_1/auditLogs/log_1`.
8. **Audit Log Impersonation**: Cashier creates audit log with `actorUid: 'another-uid'`.
9. **Cashier Master Deletion**: Cashier attempts `delete` on `/shops/shop_1/items/item_1`.
10. **Cashier Invoice Deletion**: Cashier attempts `delete` on `/shops/shop_1/invoices/inv_1`.
11. **Cashier Backup Access**: Cashier attempts `read` or `create` on `/shops/shop_1/backups/bk_1`.
12. **Client Timestamp Forgery**: Create audit log with backdated `createdAt` (`!= request.time`).
