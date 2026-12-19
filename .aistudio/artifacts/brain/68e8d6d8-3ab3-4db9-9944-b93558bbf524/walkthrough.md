# Security Summary

We ran a live backend and API security and memory audit of SmartResolve AI using temporary test accounts against the running server (`http://localhost:3000`), fixed four issues found during testing, re-tested every fix live, and removed the temporary test accounts and memory banks afterward.

## What Was Checked and Passed
- **Authentication required on all protected routes:** All 17 protected endpoints (profile, logout, dashboard, history, ticket updates, memories, reflection, single-memory delete, delete-all-memories, demo seed, conversations list/create/get/delete, and chat get/post/delete) returned HTTP 401 when called without a token, and invalid Bearer tokens also returned HTTP 401.
- **Cross-customer isolation across IDs and resources:** All 16 attempts by Customer B to access Customer A's endpoints using Customer A's customer ID (including lowercase and punctuation variants) returned HTTP 403. Using Customer B's own customer ID with Customer A's conversation ID returned HTTP 403 on read, delete, chat history, and send-message. Updating Customer A's ticket ID returned HTTP 404.
- **Hindsight memory bank scoping:** Every customer's Hindsight bank ID is derived server-side from their authenticated customer ID plus a SHA-256 suffix; passing `bankId` or `customerId` in the chat request body was ignored. Customer B's memory list contained zero of Customer A's saved facts, and attempting to delete Customer A's Hindsight document ID via Customer B's account left Customer A's memory intact.
- **Logout session revocation:** Logging out deleted the hashed session server-side, and reusing the old Bearer token returned HTTP 401 on profile, dashboard, memories, and conversations. Session tokens are kept strictly in JavaScript memory (no `localStorage`/`sessionStorage` usage).
- **Real customer memory (no hardcoded demo values):** `MemoryView` loads exclusively from the live `/api/customers/:customerId/memories` endpoint, and brand-new accounts start with 0 memories.
- **Account and frontend checks:** Demo sign-in rejected non-demo accounts, signup ignored an injected `isDemo: true` flag and never returned `passwordHash`, demo seeding rejected non-demo accounts, no unsafe HTML injection sinks were found in `src/`, and `bun audit` found zero known package vulnerabilities across 261 packages.

## Issues Found and Fixed
1. **Sensitive credential filter missed four credential formats:** Before our fix, `My pass: ...`, `My OTP code is ...`, `My API key is ...`, and `My secret key: ...` bypassed the pre-chat filter, and three of them were retained in Hindsight memory during the test. We expanded `scanAndRedactSensitiveInfo` in `server/security.ts` to block generic labeled API/secret/client keys, shorthand `pass:`/`pw:` labels, `OTP code` / `6-digit code` variants, and `acct #` bank labels—while verifying zero false positives on ordinary support messages.
2. **Malformed JSON responses leaked stack traces:** Sending invalid JSON returned a default Express HTML error page containing server stack paths. We added JSON and `/api` error-handling middleware in `server.ts` so malformed payloads return a clean HTTP 400 JSON message with no stack trace.
3. **Memory document IDs were not format-validated before delete:** Sending `../other-bank` as a document ID returned HTTP 502 after forwarding to Hindsight. We added `isValidDocumentId` in `server/security.ts` and rejected invalid or traversal-like IDs locally with HTTP 400.
4. **Punctuation-stripping customer ID matching and health metadata:** `enforceCustomerOwnership` previously stripped punctuation before comparing customer IDs, so `CUST-A!` returned HTTP 200 for Customer A. It now enforces strict trimmed uppercase matching (returning HTTP 403 on malformed IDs). We also removed unused internal `baseUrl` and `bankPrefix` fields from the public `/api/health` response.

## Notes
- The dashboard includes aggregate app-wide counts (total interactions, conversations, resolved/unresolved counts, returning customers, retrievals, and sensitive blocks), with no other customer's IDs, names, emails, or ticket content exposed.

## PoC Verification

All four issues were verified with live HTTP requests before and after patching:

- **Sensitive credential filter (chat & memory retention):**
  - *Before:* `pass_colon`, `otp_code_is`, `api_key_generic`, and `secret_key_generic` were not blocked (`pass_colon`, `api_key_generic`, and `secret_key_generic` had `retained=true`).
  - *After:* All 15 live credential payloads (`password_is`, `pass_colon`, `pw_equals`, `otp_is`, `otp_code_is`, `six_digit_code`, `api_key_gsk`, `api_key_generic`, `secret_key_generic`, `client_secret`, `bearer_jwt`, `credit_card_luhn`, `cvv_is`, `acct_hash`, `ssn`) returned `sensitiveBlocked=true` and `retained=false`, and Hindsight confirmed `bMemoryCount=0`.
  - *Regression check:* Unit checks on 6 normal support phrases (`password reset failed`, `error code 503`, `Dell XPS 15`, `pass along a description`, `invoice 12345`, `restarting the router`) returned zero false positives.
- **Malformed JSON error handling:**
  - *Before:* `POST /api/auth/login` with `{malformed` returned HTTP 400 with `leaksStack=true`.
  - *After:* Returned HTTP 400 with `{"error":"Invalid JSON request body."}` and `leaksStack=false`.
- **Document ID traversal validation:**
  - *Before:* `DELETE /api/customers/:id/memories/documents/..%2Fother-bank` returned HTTP 502.
  - *After:* Both `../other-bank` and `doc..evil` returned HTTP 400 locally without calling Hindsight.
- **Strict customer ID matching & minimal health output:**
  - *Before:* `GET /api/customers/<id>!/memories` returned HTTP 200; `/api/health` included `baseUrl` and `bankPrefix`.
  - *After:* `GET /api/customers/<id>!/memories` returned HTTP 403; `/api/health` returned only `configured`, `reachable`, and `version` (`reachable=true`).
- **Build, type check, and re-test:** `compile_applet` and `lint_applet` (`tsc --noEmit`) passed with 0 errors, and the full 9-check live re-test passed (9/9). Temporary audit accounts (`CUST-AUDITA-28159`, `CUST-AUDITB-28159`, `CUST-AUDITA-54015`, `CUST-AUDITB-54015`) and their Hindsight banks were deleted afterward.
