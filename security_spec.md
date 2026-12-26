# Security Specification — PokeBuild Analyst Firestore Rules

## 1. Data Invariants
1. **No PII Stored**: Only non-PII competitive Pokemon season metadata (`season`, `seasonNumber`, `rule`, `teamCount`, `chunkCount`, `version`) and team records (`rank`, `rating_value`, `team`) plus uploader UID are stored. Email addresses, phone numbers, and user profiles are never written to Firestore.
2. **Admin-Only Writes**: Only a signed-in user whose `request.auth.token.email_verified == true` and `request.auth.token.email == 'yutaro.nemoto@gmail.com'` may create, update, or delete `/seasons/{seasonId}` or `/seasons/{seasonId}/chunks/{chunkId}`.
3. **Public Non-PII Reads**: Any browser or device may `get` or `list` `/seasons` and `/seasons/{seasonId}/chunks` so uploaded datasets persist and display across devices without forcing viewers to log in.
4. **Master Gate & No Orphan Chunks**: Every chunk create or update verifies `existsAfter(/databases/$(database)/documents/seasons/$(seasonId))` and `incoming().seasonId == seasonId`.
5. **Bounded Arrays & Strict Keys**: Every write validates exact required + allowed keys via `hasAll`/`hasOnly`, enforces `.size()` limits on every string and array (`teams.size() <= 250`), validates `isValidId()` on document path IDs, and requires `request.time` for timestamps.
6. **Immutable Ownership & Monotonic Versioning**: On `/seasons/{seasonId}` update, `createdAt` and `createdByUid` cannot change, and `version` must increment by exactly `+1` (`incoming().version == existing().version + 1`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated create season**: `auth: null`, create `/seasons/M-9` with valid schema.
2. **Non-admin authenticated create season**: `auth: { uid: 'u2', token: { email: 'attacker@example.com', email_verified: true } }`, create `/seasons/M-9`.
3. **Unverified admin email spoof**: `auth: { uid: 'u3', token: { email: 'yutaro.nemoto@gmail.com', email_verified: false } }`, create `/seasons/M-9`.
4. **Shadow field on season create**: Admin creates `/seasons/M-9` with extra key `isVerified: true`.
5. **Forged UID on season create**: Admin creates `/seasons/M-9` with `createdByUid: 'someone_else'`.
6. **Client-forged timestamp on season create**: Admin creates `/seasons/M-9` with `createdAt: Timestamp(2020-01-01)`.
7. **Poisoned document ID**: Admin creates `/seasons/bad$id!with*spaces` or 200-char ID.
8. **Immutable field tampering on update**: Admin updates `/seasons/M-9` changing `createdAt` or `createdByUid`.
9. **Non-monotonic version on update**: Admin updates `/seasons/M-9` setting `version: 1` when existing `version` is `2`.
10. **Oversized chunk array**: Admin writes `/seasons/M-9/chunks/chunk_0` with `teams` length `251`.
11. **Mismatched chunk parent ID**: Admin writes `/seasons/M-9/chunks/chunk_0` with `seasonId: 'M-1'`.
12. **Orphan chunk creation**: Admin creates `/seasons/NON_EXISTENT/chunks/chunk_0` without creating `/seasons/NON_EXISTENT` in the same batch.
