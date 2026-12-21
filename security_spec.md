# Security Specification — Salama Warshati (Complete M1–M5)

> **Important:** Review and test `firestore.rules` with the Firebase Emulator Suite or Rules Playground before broad production rollout. Security rules are ESLint-checked (`@firebase/eslint-plugin-security-rules`) and deployed, not officially audited.

## 1. Core Data Invariants
1. **Default Deny & Verified Email**: Unmatched paths are denied unconditionally (`allow read, write: if false`). Every operation requires `request.auth != null && request.auth.token.email_verified == true`.
2. **Strict Tenant Isolation**: Every document under `/organizations/{orgId}` carries `organizationId == orgId`. Only active members (`status == 'active'`) of that exact organization can read or write data inside it.
3. **PII Isolation**:
   - `/users/{uid}` is strictly owner-only (`request.auth.uid == uid`).
   - `/organizations/{orgId}/members/{memberUid}` is readable only by the member themselves or an active `manager` (protecting member email addresses from supervisors/viewers).
   - `/invites/{inviteId}` is readable only by an active `manager` of that org or a verified user whose email matches `resource.data.email`.
   - Accident reports (which may contain a worker's **social security number**) are restricted to active managers, viewers, and supervisors explicitly assigned to the accident's `siteId`.
4. **Role & Site Enforcement (RBAC)**:
   - **manager**: full org setup, members/invites, sites, templates/sections/questions, schedules, inspections, actions, accidents, near misses, and audit log read.
   - **supervisor**: read/write inspections, actions, comments, accidents (create + mark declared), and near misses strictly within their assigned `siteIds`; read templates & assigned schedules; cannot edit sites, templates, members, schedules, or read audit log.
   - **viewer**: read-only across organization sites, templates, schedules, inspections, actions, accidents, and near misses; all writes denied.
5. **Immutable Records & Append-Only Audit Log**:
   - `inspections`, `answers`, `photos`, `comments`, `nearMisses`, and `auditLog` forbid `update` and `delete`.
   - `accidents` allow only the single transition `open -> declared` with `declaredAt == request.time` and `declaredByUid == request.auth.uid`.
6. **Field Validation & Photo Caps**:
   - Every write enforces `hasAll` / `hasOnly` (blocking ghost fields), strict ID regex `^[a-zA-Z0-9_-]+$`, `maxLength` caps synchronized with `firebase-blueprint.json` and `/src/lib/validation.ts`, and `request.time` timestamp enforcement.
   - Photos are stored exclusively in dedicated sub-collections (`inspections/{id}/photos`, `actions/{id}/photos`, `accidents/{id}/photos`, `nearMisses/{id}/photos`), capped at `<= 150 KB` client-side and `<= 160,000` chars base64 image data-URL regex in rules.

## 2. Collections Covered
- `/users/{uid}`
- `/invites/{inviteId}`
- `/organizations/{orgId}`
- `/organizations/{orgId}/members/{memberUid}`
- `/organizations/{orgId}/sites/{siteId}`
- `/organizations/{orgId}/templates/{templateId}` (+ `/sections`, `/questions`)
- `/organizations/{orgId}/inspections/{inspectionId}` (+ `/answers`, `/photos`)
- `/organizations/{orgId}/actions/{actionId}` (+ `/photos`, `/comments`)
- `/organizations/{orgId}/accidents/{accidentId}` (+ `/photos` — max 4)
- `/organizations/{orgId}/nearMisses/{nearMissId}` (+ `/photos` — max 1)
- `/organizations/{orgId}/schedules/{scheduleId}`
- `/organizations/{orgId}/auditLog/{logId}`

## 3. Recommended Pre-Rollout Verification Checklist
- Confirm **Email/Password** authentication is enabled in Firebase Console (alongside Google Sign-In).
- Verify cross-tenant isolation: an active member of Org A cannot read/write any document in Org B.
- Verify supervisor site scoping: a supervisor assigned to Site 1 cannot read or create inspections, actions, accidents, or near misses for Site 2.
- Verify viewer read-only: a viewer cannot create inspections, actions, comments, accidents, or near misses.
- Verify unverified email accounts cannot read or write any org documents.
- Verify photo upload limits reject non-image MIME types and oversized payloads (`> 160,000` chars).
- Review the Friday-excluding 48-hour accident declaration calculation with your organization's legal/safety team and the social security fund (CNAS).
- Have a qualified safety specialist review and adapt the 6 seeded example checklist templates before using them operationally.
- Test offline mode in the field on an actual Android/iOS device (airplane mode → fill inspection draft → reconnect → submit).
