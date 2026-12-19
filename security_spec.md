# WinSweep Driver Studio — Firestore Security Specification

## 1. Data Invariants
- A `/users/{userId}` workspace document can only be read, created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
- A `/users/{userId}/backups/{backupId}` snapshot can only exist beneath an existing `/users/{userId}` parent document owned by the same UID.
- No cross-user listing or reading is allowed anywhere in the database.
- All document IDs match `^[a-zA-Z0-9_\-]+$` and are bounded to 128 characters.
- `ownerId` and `createdAt` are immutable once written; timestamps must equal `request.time`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/users/alice`.
2. Authenticated user `bob` reading `/users/alice`.
3. Authenticated user `alice` writing `/users/alice` with `email_verified: false`.
4. Creating `/users/alice` with spoofed `ownerId: "bob"`.
5. Shadow field injection: adding `isAdmin: true` on `/users/alice` create or update.
6. Invalid theme enum value (`theme: "hacked"`).
7. Oversized `label` (500 chars) in `/users/alice/backups/b1`.
8. Malformed document ID (`/users/alice/backups/bad id!`).
9. Orphaned backup creation when `/users/alice` does not exist.
10. Modifying immutable `createdAt` or `ownerId` during update.
11. Client-forged timestamp (`updatedAt: "2099-01-01T00:00:00Z"` instead of `request.time`).
12. Unscoped collection list attempt without matching `resource.data.ownerId == request.auth.uid`.
