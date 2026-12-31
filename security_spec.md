# EduCore School ERP Security Specification

## 1. Data Invariants
1. Default deny catch-all at the root of `match /databases/{database}/documents`.
2. Every document ID targeted by `get`, `create`, `update`, or `delete` must pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
3. Administrative privileges require either an existing doc in `/admins/$(request.auth.uid)` or verified email `nssepb@gmail.com` with `request.auth.token.email_verified == true`.
4. `erp_users` never stores plaintext passwords; `passwordHash` and `passwordSalt` are strictly bounded hex strings generated server-side via `scrypt`. Reads are restricted to admins or the matching authenticated user (`resource.data.firebaseUid == request.auth.uid`).
5. `students`, `staff`, `student_attendance`, `staff_attendance`, `marks`, and `result_remarks` enforce strict schema key allowlists (`hasAll`/`hasOnly` on create, `affectedKeys().hasOnly(...)` on update) and mandatory `.size()` caps on every string and array field.
6. Terminal lock protection: once `isLocked == true` on attendance or `status == 'locked'` on examinations/marks, non-admin writes are rejected.
7. Media assets (`media_assets`) are strictly limited to JPEG/PNG MIME types and `sizeBytes <= 450000` bytes.
8. `audit_logs` are append-only by signed-in authorized actors; only admins may read or prune.
9. `password_reset_requests` accept validated submissions with `status == 'pending'`; only admins may read, resolve, or delete them.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. **Unauthenticated read of `/students/s1`**: Must return `PERMISSION_DENIED`.
2. **Email spoof admin write**: `token.email == 'nssepb@gmail.com'` with `token.email_verified == false`: Must return `PERMISSION_DENIED`.
3. **Shadow field on `/students/s1` create**: Adding unexpected field `isVerified: true`: Must return `PERMISSION_DENIED`.
4. **ID poisoning on `/students/<1500 chars>`**: Must return `PERMISSION_DENIED`.
5. **Plaintext password or oversized `passwordHash` on `/erp_users/u1`**: Must return `PERMISSION_DENIED`.
6. **Non-admin modifying `role` or `isActive` on `/erp_users/u1`**: Must return `PERMISSION_DENIED`.
7. **Editing locked attendance (`existing().isLocked == true`) as non-admin**: Must return `PERMISSION_DENIED`.
8. **Editing locked exam mark (`existing().status == 'locked'`) as non-admin**: Must return `PERMISSION_DENIED`.
9. **Uploading invalid MIME type (`text/html`) to `/media_assets/m1`**: Must return `PERMISSION_DENIED`.
10. **Oversized `dataUrl` (> 550KB) in `/media_assets/m1`**: Must return `PERMISSION_DENIED`.
11. **Non-admin reading another user's `/erp_users/u_other`**: Must return `PERMISSION_DENIED`.
12. **Mutating existing `/audit_logs/log1`**: Must return `PERMISSION_DENIED`.
