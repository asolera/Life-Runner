# Security Specification — Life Runner Global Leaderboard

## 1. Data Invariants

1. **One Canonical Entry Per Verified User Per Version**: Every document at `/leaderboard/{userId}` (V2) and `/leaderboard_v1/{userId}` (Versão Original) MUST have document ID `userId` equal to `request.auth.uid`, and `data.userId == request.auth.uid`.
2. **Verified Identity Required for Writes**: Only authenticated users with `request.auth.token.email_verified == true` can create or update their own leaderboard document in either collection.
3. **Zero PII Exposure**: Leaderboard documents NEVER contain `email`, `phone`, `address`, or private account metadata. Strict `hasOnly` key allowlists reject any shadow/PII fields.
4. **Monotonic High Score Integrity**: Once created, `bestScore` can only stay equal (during a profile-sync action) or strictly increase (`incoming().bestScore > existing().bestScore`). Scores are bounded integers (`0 <= bestScore <= 10000000`).
5. **Immutable Provenance & Server Timestamps**: `userId` and `createdAt` are immortal after creation. `createdAt` (on create) and `updatedAt` (on create & update) MUST equal `request.time`.
6. **Bounded & Rule-Enforced List Queries**: Listing `/leaderboard` or `/leaderboard_v1` requires authentication (`isSignedIn()`), `request.query.limit <= 50`, and a rule-evaluated predicate `resource.data.bestScore >= 0` matched by the client query `where('bestScore', '>=', 0)`.
7. **No Client Deletions**: Client `delete` operations are denied on both collections to preserve leaderboard integrity.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Fail with PERMISSION_DENIED)

1. **Unauthenticated Read/Write**: Reading or writing `/leaderboard/{uid}` with `auth == null`.
2. **Unverified Email Spoof**: Writing `/leaderboard/{uid}` with `auth.uid == uid` but `auth.token.email_verified == false`.
3. **Identity Spoofing (Cross-User Create)**: Authenticated user `alice` attempts to create `/leaderboard/bob` with `userId: "bob"`.
4. **Payload UID Mismatch**: Authenticated user `alice` attempts to create `/leaderboard/alice` with `userId: "bob"`.
5. **Shadow / Ghost Field Injection (PII / Privilege Escalation)**: Creating or updating `/leaderboard/alice` with extra fields such as `email: "alice@example.com"`, `isAdmin: true`, or `isVerified: true`.
6. **ID Poisoning**: Creating `/leaderboard/invalid$id..slash` or a 200-character document ID violating `^[a-zA-Z0-9_\-]+$` / `size() <= 128`.
7. **Resource Exhaustion (Oversized String)**: Creating `/leaderboard/alice` with a 10,000-character `displayName` or `photoURL`.
8. **XSS / Unsafe Protocol in `photoURL`**: Setting `photoURL: "javascript:alert(1)"` or `http://insecure.example/a.png`.
9. **Score Downgrade / Tampering**: Updating `/leaderboard/alice` to decrease `bestScore` from `500` to `100`, or setting `bestScore: -50` or `bestScore: 999999999` or `bestScore: "9999"`.
10. **Immortal Field Mutation**: Updating `/leaderboard/alice` while modifying `createdAt` or `userId`.
11. **Client-Forged Timestamp**: Creating or updating `/leaderboard/alice` with a fabricated past/future `updatedAt` instead of `request.time`.
12. **Unbounded Scraping / Unfiltered List Query**: Querying `/leaderboard` without `limit <= 50` or without `where('bestScore', '>=', 0)`.
