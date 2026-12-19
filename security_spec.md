# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. Every document inside `/users/{userId}` and its subcollections (`private`, `workspaces`, `doctors`, `stocks`, `rcpaAudits`, `products`, `planSets`, `docAnalyses`) strictly belongs to `userId`.
2. Unauthenticated users and other authenticated users (`request.auth.uid != userId`) have zero read, list, create, update, or delete access.
3. All writes require `request.auth.token.email_verified == true`.
4. PII (`email`) is isolated in `/users/{userId}/private/info` and never stored on the root `/users/{userId}` profile document.
5. `ownerId` / `uid` and `createdAt` are immutable on updates; all `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
6. Every `list` rule evaluates `resource.data.ownerId == request.auth.uid` (no blanket `isSignedIn()` list rules).
7. Every string and bounded array enforces explicit `.size()` bounds; all document IDs satisfy `^[a-zA-Z0-9_\-]+$` and `<= 128` chars.
8. Root catch-all denies all unlisted collections (including `/test/connection`).

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated read of `/users/u1/workspaces/default`** (`auth: null`).
2. **Cross-user read of `/users/u1/private/info`** (`auth.uid: "u2"`).
3. **Unverified email write to `/users/u1`** (`email_verified: false`).
4. **Identity spoofing on create `/users/u1/doctors/1`** (`ownerId: "u2"` while `auth.uid: "u1"`).
5. **Shadow/ghost field injection on create `/users/u1/doctors/1`** (adds `isAdmin: true`).
6. **Client-forged timestamp on create `/users/u1/workspaces/default`** (`createdAt: 2020-01-01`).
7. **Immutable field mutation on update `/users/u1/products/p1`** (changes `ownerId` or `createdAt`).
8. **ID poisoning on create `/users/u1/rcpaAudits/<200-char junk or $bad>`**.
9. **Oversized array DoS on `/users/u1/workspaces/default`** (`visitedSrs` length > 250).
10. **Oversized string DoS on `/users/u1/docAnalyses/d1`** (`summary` length > 3000).
11. **Value type poisoning on update `/users/u1/stocks/1`** (`pharmacyName: 12345` or `doctorSr: "bad"`).
12. **PII leakage on root `/users/u1`** (attempts to store `email` field outside `/users/u1/private/info`).

## 3. Verification Checklist
- Enforce all invariants inside `DRAFT_firestore.rules` with standalone `isValid*` validators called on BOTH `create` and `update`.
- Wrap updates with `incoming().diff(existing()).affectedKeys().hasOnly(...)` action allowlists.
- Run ESLint security rules check and finalize into `firestore.rules` before calling `DeployRules`.
