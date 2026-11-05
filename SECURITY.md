# Security reporting and local credentials

Keep passwords, access tokens, private keys, database connection values, customer data, and private environment files out of Git, issues, PRs, screenshots, and logs. Store development credentials outside this repository. Do not open or load the private Supabase configuration during repository administration or source audits.

For a sensitive vulnerability, use GitHub's private vulnerability reporting option if it is available for this repository. If it is unavailable, arrange a private channel with the repository owner before sharing exploit details. No reporting email or private-reporting feature is assumed to be configured. General hardening tasks may use a normal issue with the `security` label and sanitized acceptance criteria.

If a credential is suspected to be exposed, stop publication and notify the owner privately. Revoke or rotate it through an approved owner action. Keep the report limited to the affected path, commit, provider/category, and remediation status; never copy the value into a ticket. Do not delete or rewrite history as an automatic remediation step.

Historical development/demo credentials must be treated as known examples and must never be reused for real services. A scanner's clean result does not prove that a value was never reused elsewhere.

Run the allowlisted scan documented in `docs/collaboration/development-workflow.md`. Do not point a directory scanner at the live project root: private ignored files can still be read by some tools. Inspect PDFs and other binary documents separately. Do not upload source code, environment files, or scanner findings to third-party scanning services.

Database proposals under `docs/database/proposals/` are documentation only. They are not approved migrations. Database connections, schema changes, seeds, resets, and destructive tests require their own target-specific approval and must not run as part of collaboration setup.
