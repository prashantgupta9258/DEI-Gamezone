# ArcadeDeck Firestore Security Specification

## 1. Data Invariants

1. **Ownership & Identity Integrity**: Every `/games/{gameId}` and `/gamePosters/{gameId}` document must have an immutable `ownerId` matching the creating authenticated, email-verified user's `request.auth.uid`.
2. **Visibility Gate**: Public games (`visibility == 'public'`) may be read and listed by anyone; private games (`visibility == 'private'`) may only be read or listed by their `ownerId`.
3. **Poster Relational Atomicity (Master Gate)**:
   - A `/gamePosters/{gameId}` document can only exist for an existing (or atomically batch-created) `/games/{gameId}` document owned by the same user.
   - A `/games/{gameId}` document with `hasUploadedPoster == true` requires `/gamePosters/{gameId}` to exist after the write (`existsAfter`).
   - Reading `/gamePosters/{gameId}` inherits visibility synchronously from `/games/{gameId}`; listing `/gamePosters` is unconditionally denied.
4. **Action-Scoped Updates**:
   - Only the verified owner can edit game metadata (`title`, `playUrl`, `posterUrl`, `hasUploadedPoster`, `genre`, `description`, `visibility`, `featured`, `updatedAt`) and never tamper with `ownerId`, `createdAt`, or `playCount`.
   - Any verified signed-in user launching an accessible game can strictly increment `playCount` by `+1` along with `updatedAt == request.time`.
5. **Temporal & Volumetric Bounds**: All `createdAt`/`updatedAt` timestamps must match `request.time`. All strings and document IDs are strictly size- and regex-validated. No PII is stored in Firestore.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target | Malicious Payload / Operation | Expected Result |
|---|--------------|--------|-------------------------------|-----------------|
| 1 | Shadow Field Injection | `create /games/g1` | Valid game + extra field `isAdmin: true` | `PERMISSION_DENIED` |
| 2 | Identity Spoofing | `create /games/g2` | `ownerId: "victim-uid"` while signed in as `"attacker-uid"` | `PERMISSION_DENIED` |
| 3 | Unverified Email Write | `create /games/g3` | Valid game with `email_verified: false` | `PERMISSION_DENIED` |
| 4 | Non-Zero Initial Play Count | `create /games/g4` | Valid game with `playCount: 99999` | `PERMISSION_DENIED` |
| 5 | Timestamp Forgery | `create /games/g5` | `createdAt: "2020-01-01T00:00:00Z"` (not `request.time`) | `PERMISSION_DENIED` |
| 6 | Path ID Poisoning | `create /games/bad$id..with/junk` | Invalid characters or >128 char document ID | `PERMISSION_DENIED` |
| 7 | Javascript Protocol XSS Link | `create /games/g7` | `playUrl: "javascript:alert(1)"` | `PERMISSION_DENIED` |
| 8 | Orphaned Uploaded Poster Flag | `create /games/g8` | `hasUploadedPoster: true` without matching `/gamePosters/g8` | `PERMISSION_DENIED` |
| 9 | PlayCount Jump Abuse | `update /games/pub1` | Incrementing `playCount` by `+500` instead of `+1` | `PERMISSION_DENIED` |
| 10 | Owner Field Mutation | `update /games/g1` | Owner attempts to change `ownerId` or `createdAt` | `PERMISSION_DENIED` |
| 11 | Private Game Scraping | `get /games/priv1` & `list /games` | Non-owner attempts to read another user's `visibility: "private"` game | `PERMISSION_DENIED` |
| 12 | Oversized / Non-Image Poster Blob | `create /gamePosters/g1` | `posterData: "data:text/html;base64,..."` or >260,000 chars | `PERMISSION_DENIED` |
