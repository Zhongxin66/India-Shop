# KalaKart Firestore Security Specification

## 1. Data Invariants
1. **Strict Admin-Only Firestore Access**: All Firestore reads (`get`, `list`) and writes (`create`, `update`, `delete`) across `/users/{userId}` and its subcollections (`addresses`, `wishlist`, `cart`, `orders`, `commissionHistory`), `/products/{productId}`, `/trackingPhotos/{photoId}`, and `/admins/{userId}` are strictly restricted to verified administrators (`isAdmin()`, requiring `request.auth != null && request.auth.token.email_verified == true` plus the authorized admin email or `/admins/{uid}` record). Non-admin storefront clients operate exclusively through authenticated Express API endpoints (`/api/*`) and never read or write Firestore directly.
2. **Schema & Balance Protection**: Even for `isAdmin()`, every `create` and `update` must satisfy its strict entity validation helper (`hasAll` + `hasOnly`), bounded string lengths, regex document ID validation (`isValidId()`), bounded numeric metrics (`balance` within `[-10000000, 10000000]`, `creditScore` within `[0, 1000]`), and explicit `affectedKeys().hasOnly(...)` action allowlists. On `commissionHistory`, admin updates can adjust `itemCount`/`summaryTitle` product order quantities without altering `subtotal` or `commissionEarned`.
3. **Immutable Identity, Creation Timestamps & Write-Once Delivery IDs**: `uid`, `ownerId`, `productId`, `orderNumber`, and `createdAt` cannot be modified after document creation; `createdAt` and `updatedAt` must equal `request.time`. On `addresses`, an assigned `deliveryId` (bounded `<= 64` chars) is write-once and cannot be altered or reassigned once set (`!('deliveryId' in existing()) || incoming().deliveryId == existing().deliveryId`).
4. **Administrator-Only Catalog & Tracking Photos**: All reads and mutations on `/products/{productId}` and `/trackingPhotos/{photoId}` require `isAdmin()`, strict schema validation, and explicit `affectedKeys().hasOnly(...)` update allowlists.
5. **No Self-Assigned Privileges**: All client SDK writes to `/admins/{userId}` are unconditionally denied (`allow list, create, update, delete: if false;`), and unallowlisted shadow fields are rejected across every collection.

## 2. Adversarial "Dirty Dozen" Payloads
1. **Non-Admin User Profile Read/Write**: Non-admin user reading or writing `/users/{uid}` -> Rejected by `isAdmin()`.
2. **Non-Admin Address / Delivery ID Tampering**: Non-admin creating or updating `/users/{uid}/addresses/{addrId}` -> Rejected by `isAdmin()`.
3. **Delivery ID Overwrite Attack (`update`)**: Attempting to change an already-assigned `deliveryId` on `/users/{uid}/addresses/{addrId}` -> Rejected by `(!('deliveryId' in existing()) || incoming().deliveryId == existing().deliveryId)`.
4. **Ghost Field Injection (`create`)**: Adding `"isAdmin": true` or `"role": "admin"` to `/users/{uid}` -> Rejected by `data.keys().hasOnly(...)`.
5. **Non-Admin Catalog Mutation (`create`/`update`/`delete`)**: Non-admin modifying `/products/{productId}` -> Rejected by `isAdmin()`.
6. **Non-Admin Tracking Photo Access (`get`/`list`/`create`/`update`)**: Non-admin accessing `/trackingPhotos/{photoId}` -> Rejected by `isAdmin()`.
7. **Unverified Admin Email Spoof**: Request with admin email claim and `email_verified: false` -> Rejected by `isVerifiedUser()`.
8. **Resource Exhaustion / ID Poisoning (`create`)**: Using a 1,500-character document ID or `street` exceeding 200 chars -> Rejected by `isValidId()` and `.size() <= 200`.
9. **Client-Forged Timestamp (`create`)**: Passing a client-supplied timestamp instead of `request.time` -> Rejected by `incoming().createdAt == request.time`.
10. **Shadow Update on Order / Product / Tracking Photo (`update`)**: Modifying unallowlisted fields like `orderNumber` or `userId` -> Rejected by `affectedKeys().hasOnly(...)`.
11. **Financial Tampering on Commission History (`update`)**: Modifying `subtotal` or `commissionEarned` on `/users/{uid}/commissionHistory/{id}` -> Rejected by `incoming().subtotal == existing().subtotal && incoming().commissionEarned == existing().commissionEarned`.
12. **Admin Membership Escalation**: Any client write to `/admins/{userId}` -> Rejected by `allow create, update, delete: if false;`.
