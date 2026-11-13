# Auth and account security: risk register

Owner decision 2026-11-13: Option C is approved as an **interim** approach for development and validation only, **not for production**. RT01 must stay tracked as an unresolved risk. Status: proposals only; nothing is deployed.

| Id | Risk | Severity | Status | Mitigation in the proposals | Exit criteria |
| --- | --- | --- | --- | --- | --- |
| **RT01** | Code running as `vb_app` (bug or SQL injection) can create a login session for any **buyer or seller** account | High | **OPEN, tracked; not accepted for production** | 0009/0010: sessions only through `issue_login_session` (refuses disabled or locked accounts, cap 20, staff sign-ins audited); staff power additionally needs TOTP (0008); direct token writes revoked (0010) | Option B implemented (0011) after spike acceptance, or another owner-approved closure. **Blocks production launch** unless the owner decides otherwise in writing. |
| P1 | Logout racing with refresh leaves a valid session | P1 | Closed in the proposal (0009); open until implemented | session lineage, atomic rotation, server-authoritative logout (L19 reproduces, L20–L22 fixed) | 0009 plus API release live; backend integration tests |
| AT1 | Access tokens (JWT, 15 min) stay valid after logout | High | Closed in the proposal; open until implemented | `sid` claim plus `validate_access_session` on every request (K15–K23) | API checks `sid` on every authenticated route |
| AUD-01 | `vb_app` can change roles, shops, passwords, status | High | Closed in the proposal; open until implemented | 0008 functions plus 0010 revocation | 0010 applied after the API release |
| RT03 | Password-reset token generation by `vb_app` | High | Closed in the proposal; open until implemented | outbox plus `vb_mailer` (0009) | mail worker live; 0010 applied |
| RT02 / RT04 / RT05 / RT06 | Free token lifetimes, revived sessions, readable hashes, unlimited sessions | Medium / Low | Closed in the proposal | guard trigger, revocation, cap | 0009 and 0010 applied |
| L1 | `log_parameter_max_length = -1`: parameters would be logged if statement logging is ever enabled | Medium (latent) | Open | requirement R1 (bound parameters) | recommended setting `0`, approved and applied |
| L2 | `auto_explain` logs statements of 10 s or longer with parameters | Medium (latent) | Open | R2: auth calls time out at 3 s or less | recommended `auto_explain.log_parameter_max_length = 0` |
| G1 | 10-second concurrent-refresh grace window | Low | **Accepted for testing only** (owner) | the window never issues a token or restores a revoked session (K01, K16, L21, L22) | re-assess before production with the backend client behaviour |
| ENUM | Login timing reveals whether an email exists (no Argon2id verify for unknown emails today) | Low | Open (API) | database throttle is enumeration-neutral (Q04, E02) | API verifies against a dummy hash for unknown emails |
