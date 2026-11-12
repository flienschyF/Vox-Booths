# Refresh tokens: findings and remediation

- **Findings:** reproduced on today's schema in [REVIEW.md](REVIEW.md), with probes in `probes/` and `run-review.sh`.
- **Remediation (revision 3):** part of the integrated plan in [`../auth/README.md`](../auth/README.md).
  - **0009** (additive): session lineage and atomic rotation, which also fixes the backend's P1 logout-vs-refresh race. It also adds the token guard (RT02/RT04), the throttle and session cap, and the password-reset outbox and mail worker (RT03).
  - **0010** (revocation): removes `vb_app`'s direct access to `refresh_tokens`.
- **RT01:** narrowed, not closed. Full closure is discussed in [`../auth/PASSWORD_VERIFICATION_ASSESSMENT.md`](../auth/PASSWORD_VERIFICATION_ASSESSMENT.md).
- **Withdrawn:** the earlier drafts `0009a`/`0009b` (revision 2.1) put bcrypt password verification in the database. The owner did not approve that design, so they are removed.
