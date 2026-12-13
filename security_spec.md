# Security Specification & Payload-First TDD

## 1. Data Invariants
1. **Owner Isolation (PII & Projects)**: A user profile at `/users/{userId}` can only be read or written by the verified authenticated user matching `userId`.
2. **Project Ownership**: Every `/projects/{projectId}` document requires `ownerId == request.auth.uid`, valid ID format (`^[a-zA-Z0-9_\-]+$`), verified email, and server timestamp integrity (`createdAt == request.time`, `updatedAt == request.time`).
3. **Immutable Ownership & Creation Time**: On update, `ownerId`, `id`, and `createdAt` cannot change.
4. **Master Gate for Version History**: A version snapshot at `/projects/{projectId}/versions/{versionId}` can only be created, read, listed, or deleted if the parent `/projects/{projectId}` exists and its `ownerId == request.auth.uid`. Version snapshots are immutable after creation (`allow update: if false`).
5. **Bounded Arrays & Strict Key Allowlists**: Every document uses `keys().hasAll(...) && keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update; arrays (`tracks`, `clips`, `markers`, `mediaManifest`) are strictly size-bounded.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Yield PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `get` on `/users/userA`.
2. **Unverified email write**: Authenticated user with `email_verified: false` attempts to create `/projects/proj1`.
3. **Owner spoofing on create**: User A creates `/projects/proj1` with `ownerId: "userB"`.
4. **Shadow field injection on create**: User A creates `/projects/proj1` with extra field `isAdmin: true`.
5. **Shadow field injection on update**: User A updates `/projects/proj1` adding `ghostField: "hack"`.
6. **Owner reassignment on update**: User A updates `/projects/proj1` changing `ownerId` to `"userB"`.
7. **Timestamp forgery on create**: User A creates `/projects/proj1` with backdated client `createdAt`.
8. **ID poisoning**: User A creates `/projects/../../etc/passwd` or a 500-char document ID.
9. **Blanket list scraping**: User B executes `list` on `/projects` without `where('ownerId', '==', 'userB')`.
10. **Orphan version write**: User A creates `/projects/nonexistent/versions/v1`.
11. **Cross-owner version injection**: User B creates `/projects/projOwnedByA/versions/v1` even with `ownerId: "userB"`.
12. **Mutating immutable version history**: User A attempts `update` on `/projects/proj1/versions/v1`.
