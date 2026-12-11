# KalaKart Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership**: Every document under `/users/{userId}` and its subcollections (`addresses`, `wishlist`, `cart`, `orders`, `commissionHistory`) must have `uid == userId` or `ownerId == userId` and is readable/writable only by that verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or a verified admin (`isAdmin()`).
2. **Privilege & Balance Protection**: Non-admin users on `create` can only initialize `vipLevel == 'VIP 1'`, `creditScore == 100`, `balance == 0`, `accountStatus == 'active'`, and on `update` can only modify non-privileged profile fields (`displayName`, `email`, `phone`, `loginMethod`, `linkedAccountId`, `defaultPaymentMethod`, `lastLoginAt`, `updatedAt`). Only `isAdmin()` can mutate `vipLevel`, `creditScore`, `balance`, `accountStatus`, or adjust `itemCount`/`summaryTitle` product order quantities on `commissionHistory` without altering `subtotal` or `commissionEarned`.
3. **Immutable Identity & Creation Timestamps**: `uid`, `ownerId`, `productId`, `orderNumber`, and `createdAt` cannot be modified after document creation; `createdAt` and `updatedAt` must equal `request.time`.
4. **Catalog Visibility Guard**: Public `list` queries on `/products` are constrained by `resource.data.wishlistOnly == false` (with an `isAdmin()` override for admin catalog management) so wishlist-only items cannot be enumerated from public product listings.
5. **Tracking Photo Access Control**: `/trackingPhotos/{photoId}` records can only be listed/created/updated/deleted by `isAdmin()`, and single-document reads are limited to `isAdmin()` or the owning user.
6. **Terminal Order Locking**: Once an order reaches `status == 'Delivered'`, non-admin updates are blocked.
7. **No Self-Assigned Privileges**: Users cannot create or mutate `/admins/{userId}` documents or inject unallowlisted fields into any collection.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Ghost Field Injection on User Profile (`create`)**: Adding `"isAdmin": true` or `"role": "admin"` to `/users/{uid}` -> Rejected by `data.keys().hasOnly(...)`.
2. **Initial Balance / VIP Spoofing on User Profile (`create`)**: Creating `/users/{uid}` with `balance: 999999` or `vipLevel: 'VIP 5'` as a non-admin -> Rejected by non-admin create invariant (`balance == 0`, `vipLevel == 'VIP 1'`).
3. **Self-Credit / Unfreeze Attack (`update`)**: User updating their own `balance`, `creditScore`, `vipLevel`, or `accountStatus` on `/users/{uid}` -> Rejected by `affectedKeys().hasOnly(...)`.
4. **Identity Spoofing on Address (`create`)**: Creating `/users/victimUid/addresses/addr1` with `ownerId: "victimUid"` while signed in as `attackerUid` -> Rejected by `isOwner(userId)`.
5. **Cross-User Owner Mutation (`update`)**: Updating `ownerId` on an existing address -> Rejected by `incoming().ownerId == existing().ownerId`.
6. **Unverified Email Bypass (`create`)**: Attempting write with `email_verified: false` -> Rejected by `isVerifiedUser()`.
7. **Resource Exhaustion / ID Poisoning (`create`)**: Using a 1,500-character document ID or `street` exceeding 200 chars -> Rejected by `isValidId()` and `.size() <= 200`.
8. **Client-Forged Timestamp (`create`)**: Passing a past/future string timestamp instead of `request.time` -> Rejected by `incoming().createdAt == request.time`.
9. **Shadow Update on Order (`update`)**: Modifying `total` or `orderNumber` alongside `status` -> Rejected by `affectedKeys().hasOnly(['status', 'updatedAt'])`.
10. **Terminal Order Reversal (`update`)**: Changing a `'Delivered'` order back to `'Packed'` as a non-admin -> Rejected by `existing().status != 'Delivered'`.
11. **Non-Admin User Enumeration (`list`)**: Regular signed-in user calling `list` on `/users` or `/trackingPhotos` -> Rejected by `allow list: if isAdmin();`.
12. **Wishlist-Only Catalog Scraping (`list`)**: Non-admin publicly listing `/products` expecting `wishlistOnly: true` items -> Rejected unless query explicitly filters `wishlistOnly == false`.
