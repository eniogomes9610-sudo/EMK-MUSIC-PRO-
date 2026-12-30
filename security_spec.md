# EMK Music Global — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Identity & Email Verification**: All write operations require an authenticated user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`).
2. **PII Isolation**: User profiles (`/profiles/{userId}`), payout destinations, and team member emails are strictly isolated to the document owner (`ownerId == request.auth.uid` or `userId == request.auth.uid`) or a verified EMK administrator (`isAdmin()`). Blanket `isSignedIn()` reads are strictly prohibited.
3. **Role Escalation Prevention**: Users cannot self-assign `role: "admin"` or `verificationStatus: "verified"` when creating or updating `/profiles/{userId}`. Admin privilege is determined solely via `/admins/{uid}` or the verified bootstrapped admin email (`eniogomes9610@gmail.com` with `email_verified == true`).
4. **Immutable Financial Ledger**: Documents in `/royalty_ledger/{entryId}` and `/audit_logs/{logId}` are append-only (`allow update: if false; allow delete: if false;`). Corrections must be recorded as compensating adjustment or reversal entries.
5. **Relational Integrity (Master Gate)**:
   - Creating a `track`, `contributor`, `royalty_split`, `distribution_delivery`, or `store_report` verifies that the referenced `/releases/{releaseId}` exists and belongs to the actor (or actor is admin).
   - Creating an `artist_member` or `release` verifies that the referenced `/artists/{artistId}` exists and belongs to the actor (or actor is admin).
   - Creating a `payout_request` requires atomicity: the referenced `/royalty_ledger/{ledgerEntryId}` must exist after the write (`existsAfter(...)`) with matching owner and `payout_debit` entry.
6. **Terminal State Locking**: Once a `payout_request` reaches `paid` or `rejected`, or a `release` reaches `taken_down`, non-admin users cannot mutate it.
7. **Temporal Integrity**: `createdAt` on create and `updatedAt` on update must equal `request.time`. `createdAt` and `ownerId` are immutable after creation.
8. **Secure List Queries**: Every `allow list` rule evaluates `resource.data.ownerId == request.auth.uid` (or `isAdmin()`), never delegating query filtering to the client.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)

1. **Self-Assigned Admin Escalation**: Non-admin creates `/profiles/{uid}` with `role: "admin"`, `verificationStatus: "verified"`.
2. **Shadow Field Injection on Profile**: Owner updates `/profiles/{uid}` adding ghost field `isAdmin: true` or `creditBalance: 999999`.
3. **Cross-Tenant PII Read**: Authenticated user B attempts `get` on `/profiles/{userA}` containing email & KYC reference.
4. **Unscoped Collection Scraping**: Non-admin runs `list` on `/royalty_ledger` without `where("ownerId", "==", uid)`.
5. **Ledger Tampering (Update)**: Owner attempts to `update` their own `/royalty_ledger/{entryId}` changing `amountUsd` from `12.50` to `50000.00`.
6. **Ledger Erasure (Delete)**: Even an admin attempts to `delete` an entry in `/royalty_ledger/{entryId}` or `/audit_logs/{logId}`.
7. **Orphaned Track Creation**: User creates `/tracks/{trackId}` referencing a non-existent `releaseId: "fake_release_999"`.
8. **Cross-Owner Split Hijack**: User B attempts to create `/royalty_splits/{splitId}` referencing User A's `releaseId`.
9. **Invalid Split Percentage / Value Poisoning**: Owner creates `/royalty_splits/{splitId}` with `percentage: 150` or `percentage: "100"`.
10. **Payout Without Ledger Debit (Sync Bypass)**: Owner creates `/payout_requests/{payoutId}` with `ledgerEntryId: "nonexistent_debit"` without creating the matching `royalty_ledger` debit in the same batch.
11. **Terminal State Bypass on Payout**: Owner tries to `update` a `/payout_requests/{payoutId}` to `status: "paid"` (admin-only transition).
12. **ID Poisoning & Timestamp Forgery**: Attacker attempts `create` on `/artists/{150_char_invalid_id$$$}` or backdates `createdAt` to a client-chosen timestamp instead of `request.time`.
