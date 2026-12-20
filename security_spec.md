# Security Specification — Karsa Studio

## 1. Data Invariants
1. Every document in `projects`, `schedules`, `agents`, and `studios/{ownerId}/settings` is strictly owned by `ownerId == request.auth.uid`.
2. Users must have `request.auth != null && request.auth.token.email_verified == true` for all write operations.
3. Subcollections `projects/{projectId}/scenes/{sceneId}` and `projects/{projectId}/reviews/{reviewId}` verify parent project ownership via `get(/databases/$(database)/documents/projects/$(projectId)).data.ownerId == request.auth.uid`.
4. All document IDs match `^[a-zA-Z0-9_\-]+$` and are at most 128 characters.
5. `ownerId`, `projectId`, and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
6. List queries enforce `resource.data.ownerId == request.auth.uid` inside the rule.
7. Once a `VideoProject.status` is `'published'`, standard updates cannot downgrade or rewrite it.
8. Strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly` on update) block shadow fields.

## 2. Dirty Dozen Attack Payloads (All must yield PERMISSION_DENIED)
1. Unauthenticated read on `/projects/proj_1`.
2. Cross-user `get` on `/projects/proj_other` where `ownerId != request.auth.uid`.
3. Spoofed `ownerId` on create: `{ ownerId: "victim_uid", ... }`.
4. Unverified email write attempt (`email_verified: false`).
5. Shadow field injection on project create: `{ ..., isAdmin: true }`.
6. Oversized ID poisoning: `/projects/${"a".repeat(200)}`.
7. Oversized caption (>2200 chars) or title (>140 chars) payload.
8. Invalid array on `platforms` with 4 items or non-string element.
9. Updating immutable `ownerId` or `createdAt` on an existing project.
10. Creating a scene under another user's `/projects/proj_other/scenes/sc_1`.
11. Modifying a `published` project back to `draft`.
12. Client-spoofed timestamp: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
