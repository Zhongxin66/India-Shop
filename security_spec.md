# KalaKart Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and its subcollections (`addresses`, `wishlist`, `cart`, `orders`) must have `uid == userId` or `ownerId == userId` and is readable/writable only by that verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or an admin.
2. **Immutable Identity & Creation Timestamps**: `uid`, `ownerId`, `productId`, `orderNumber`, and `createdAt` cannot be modified after document creation; `createdAt` and `updatedAt` must equal `request.time`.
3. **Catalog Visibility Guard**: Public `list` queries on `/products` are constrained by `resource.data.wishlistOnly == false` so wishlist-only items cannot be enumerated from public product listings.
4. **Terminal Order Locking**: Once an order reaches `status == 'Delivered'`, non-admin updates are blocked.
5. **No Self-Assigned Privileges**: Users cannot create or mutate `/admins/{userId}` documents or inject unallowlisted fields into any collection.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Ghost Field Injection on User Profile (`create`)**: Adding `"isAdmin": true` or `"balance": 999999` to `/users/{uid}` -> Rejected by `data.keys().hasOnly(...)`.
2. **Identity Spoofing on Address (`create`)**: Creating `/users/victimUid/addresses/addr1` with `ownerId: "victimUid"` while signed in as `attackerUid` -> Rejected by `isOwner(userId)`.
3. **Cross-User Owner Mutation (`update`)**: Updating `ownerId` on an existing address -> Rejected by `incoming().ownerId == existing().ownerId`.
4. **Unverified Email Bypass (`create`)**: Attempting write with `email_verified: false` -> Rejected by `isVerifiedUser()`.
5. **Resource Exhaustion / ID Poisoning (`create`)**: Using a 1,500-character document ID or `street` exceeding 200 chars -> Rejected by `isValidId()` and `.size() <= 200`.
6. **Client-Forged Timestamp (`create`)**: Passing a past/future string timestamp instead of `request.time` -> Rejected by `incoming().createdAt == request.time`.
7. **Shadow Update on Order (`update`)**: Modifying `total` or `orderNumber` alongside `status` -> Rejected by `affectedKeys().hasOnly(['status', 'updatedAt'])`.
8. **Terminal Order Reversal (`update`)**: Changing a `'Delivered'` order back to `'Packed'` as a non-admin -> Rejected by `existing().status != 'Delivered'`.
9. **Type Poisoning on Cart Quantity (`create`/`update`)**: Sending `"quantity": "5"` or `quantity: 0` -> Rejected by `data.quantity is int && data.quantity >= 1 && data.quantity <= 50`.
10. **PII Cross-Read (`get`)**: User A attempting `get(/users/userB/addresses/addr1)` -> Rejected by `isOwner(userId)`.
11. **Admin Role Escalation (`create`)**: Creating `/admins/{attackerUid}` with `{ role: 'admin' }` -> Rejected by `allow write: if false;`.
12. **Wishlist-Only Catalog Scraping (`list`)**: Publicly listing `/products` expecting `wishlistOnly: true` items -> Rejected unless query explicitly filters `wishlistOnly == false`.
