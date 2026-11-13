# Operator procedure: first Super Admin and staff enrollment links

Applies only after 0008a exists in an environment. **On any hosted environment each run needs a written owner approval on GitHub** that names the environment, the operator, the step and the target email. Nothing here is approved today.

`bootstrap_super_admin` and `operator_issue_staff_enrollment` have no EXECUTE grant. Only their owner (`vb_owner`) can run them, and they also require `session_user = vb_migrator`. The runtime role `vb_app` cannot call them (tests X17, X18). An operator therefore:

1. Logs in as `vb_migrator`, using the private credential, over TLS, with no credential on the command line.
2. Runs `SET ROLE vb_owner;`.
3. Runs exactly one of these:
   - **Empty system only (no Super Admin row exists at all):**
     `SELECT * FROM voxbazaar.bootstrap_super_admin('<new id>', '<email>', '<argon2id hash>', '<full name>');`
     Create the hash on the operator's machine with `bun -e "console.log(await Bun.password.hash(prompt('Password: '), { algorithm: 'argon2id' }))"`. The plain password never goes into SQL.
   - **Transition (existing staff without a second factor):**
     `SELECT voxbazaar.operator_issue_staff_enrollment('<staff user id>', NULL);`
   - **Recovery (a staff member lost their second factor and no Super Admin can reset it, for example the last Super Admin):**
     `SELECT voxbazaar.operator_issue_staff_enrollment('<staff user id>', '<reason, including the approval reference>');`
     Before running it, confirm the person's identity outside the system, for example by a video call with the owner. Their open staff sessions end at once.
4. Sends the returned enrollment token to that person through a private channel. The token works once, for 72 hours. It opens the enrollment page, which shows the authenticator secret once.
5. Records in the approval thread: the step, the target email, the time and the audit_log row. Never the token.

Both functions write `audit_log` with the actor `operator:vb_migrator`.

**Refusals.**
- Bootstrap refuses once any Super Admin row exists (B01).
- For an account that already has a confirmed second factor, the operator path requires a reason and is logged as `RECOVERY`. Prefer `reset_staff_mfa` by a Super Admin whenever one is available.

**Revision 5.**
- The second argument is now always passed: `NULL` for the transition, a reason for recovery. The repository migration policy refuses argument defaults.
- The password-reset canary of the 0011 cutover is also an operator step: [../auth/MAILER_CONTRACT.md](../auth/MAILER_CONTRACT.md) §6.
