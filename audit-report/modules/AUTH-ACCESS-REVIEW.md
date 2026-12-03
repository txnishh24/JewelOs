# JewelOS module review: Authentication, PIN and permissions

- **Date:** 2 Dec 2026
- **Code reviewed:** `main` at `cb80675` (batch78 build on main; live is batch77)
- **Type:** read-only audit. No app code changed, nothing deployed, no migration applied, no live endpoint or live shop touched.

## Executive verdict

**CONDITIONALLY READY** for a trusted-shop pilot. **NOT READY** for commercial production with untrusted staff accounts.

In plain words:

- **Shops are kept apart.** I found no way for one shop's login to read or write another shop's data. The server works out the shop from a signed session token and the user's current record; the client cannot name a shop.
- **Login itself is solid.** Passwords are hashed (PBKDF2, 100k rounds), failed logins are throttled on the server, a removed user is cut off on the next request, and a password change signs out every other device.
- **Inside a shop, roles are mostly a screen-level promise, not a server rule.** Every role (staff and read-only included) downloads the whole shop file, including cost prices, profit inputs, Girvi loans, purchases and karigar names. The app hides them; a staff member with a laptop and the browser's developer tools can read them. A staff login can also save a changed shop file: the server's role check only writes a log line today (`ROLE_CHECK_MODE=log`), so it refuses nothing.
- **The 4-digit PIN guards the device, not the person.** It is one PIN per shop per device. If the owner leaves their session open on the counter phone, anyone who knows the counter PIN unlocks the owner's session.

Safe for a pilot where the owner trusts everyone who has a login. Not safe to sell as "staff cannot see your costs or change your records".

## Module scope and architecture

| Layer | Where | What it does |
|---|---|---|
| Login, signup, staff, password | `supabase/functions/auth-gateway/index.ts` | HMAC-signed session tokens (6 h), PBKDF2 passwords, server login throttle, add/remove staff, reset codes by email |
| Shop data access | `supabase/functions/store-proxy/index.ts` | Verifies the token, re-reads the user record on every call, resolves the shop row server-side, GET/PUT of the whole shop blob, counters, karigar ledger |
| Server role rules | `supabase/functions/store-proxy/role-check.ts` | Diff of stored vs new blob for manager/staff saves. Runs in `log` mode only |
| Database | `supabase/migrations/001`, `003`, `008`, `009`, `013`, `014`, `015` | RLS lockdown (anon/authenticated revoked on every table), reset-code guess limit, auth_store compare-and-swap, login throttle, store history |
| Payments | `supabase/functions/razorpay-webhook/index.ts` | Signed webhook sets `plan` (billing is outside the app; this function is unused) |
| Client gates | `js/05-auth-login.js` 716-800 (`isOwner`, `isManager`, `isStaff`, `canSeeProfit`, `ownerGate`, `guardWrite`, discount caps) | Hide screens and refuse actions in the browser |
| Device PIN and auto-lock | `js/04-orders-detail.js` 1050-1570, `js/01-sync-core.js` 3126-3140, `js/02-ui-inactivity-modals.js` 1-25 | 4-digit PIN, 5-minute idle lock, Forgot PIN needs the account password |
| Session on device | `js/05-auth-login.js` 87-145, 179-200 | Token kept in `localStorage` with its expiry; sign-out wipes shop data from the device |

Data flow: login form, then `auth-gateway/login` returns token + user + shop, then the client stores them in `localStorage`, then every load/save goes to `store-proxy` with `x-session-token`, then `store-proxy` verifies the HMAC, re-reads `auth_store.users` and `auth_store.shops`, takes the role from the live user record, then reads or compare-and-swap writes `public.store` for that shop only.

## What is genuinely good

- **Tenant isolation.** `store-proxy` ignores any client-supplied shop key and resolves `rowKey` from the session's `shopId` plus the user's current record (`store-proxy/index.ts` `resolveTenant`). A token whose user moved shop or was removed gets 401. RLS revokes anon/authenticated on `store`, `auth_store`, `login_attempts`, `payment_events`, `password_reset_tokens` (`001_lockdown_rls.sql`), and the SQL tests confirm anon cannot call the throttle RPC.
- **Live role, not token role.** Role is read from `auth_store` on every request, so a demotion or removal takes effect at once.
- **Session versioning.** Change-password and reset-password bump `sessionVersion`; every older token fails on both functions.
- **Login throttle.** Server-side, atomic, per email, with a separate bucket per known device so an attacker cannot lock the owner out of their own phone (`009_login_throttle.sql`, `auth-gateway` login route). Constant work for unknown emails (dummy hash).
- **Reset codes.** Hashed, 15 min life, 5 guesses then burned, 3 per hour, never logged, refused when no mail provider is set.
- **Read-only role** cannot PUT or use counters (`CAN_WRITE`, `store-proxy/index.ts:148`).
- **Karigar ledger** endpoints are owner/manager only, with owner-only journal types and the approver stamped by the server.
- **Owner role cannot be granted** through add-staff; only signup creates an owner.
- **Markup refused** in names and shop details server-side (stored XSS on invoices closed).

## Findings

Severity: P0 catastrophic / cross-shop / critical financial corruption; P1 major operation broken or serious security hole; P2 important defect with a workaround; P3 minor.

### P0

**P0-1. Possibly leaked Supabase service-role key, not yet rotated (operational, unverified).**
- Evidence: `HANDOFF.md` WAITING ON TANISH, 189th entry: a full service-role JWT was found in a plugin's local notes on Tanish's PC; deleted, not rotated. Retirement plan is PR 6 (draft, not deployed).
- Why P0: that key bypasses every check in this report and reads/writes every shop.
- Not verified: whether that key is the live one. I did not and cannot check the live project.
- Fix: finish the service-key retirement (PR 6 and the dashboard step) in December. Already tracked; this audit only confirms it remains the single biggest auth risk.

### P1

**P1-1. Staff can rewrite the whole shop file; the server role check refuses nothing.**
- Where: `store-proxy/index.ts:66` (`ROLE_CHECK_MODE` defaults to `log`), `:392-405` (the check only logs unless `enforce`; any error inside "fails open").
- Scenario: a staff user signs in, opens developer tools, edits `S` (for example sets `S.sales = []`, changes `S.rates`, rewrites Girvi amounts) and lets the app save. `store-proxy` logs `role-check log ... code=staff_delete` and saves it.
- Damage limit: `store_history` keeps the newest 3 copies plus the first copy of each 24 h (`014_...sql:37-39`). Recovery needs a manual restore; the restore tool is on `claude/phase0-remediation`, not `main`.
- Fix: deploy the R36 rules in `log`, close the R36 blockers (below), then switch to `enforce` (Tanish's word, env change, instantly reversible).

**P1-2. Every role downloads cost, profit, Girvi, purchases and karigar data.**
- Where: `store-proxy/index.ts:350-367` returns the stored row unchanged to every `CAN_READ` role. The client hides it (`canSeeProfit()` is owner-only, `js/05-auth-login.js:734`) and keeps a full copy in `localStorage` (`ssj_cache`, `js/04-orders-detail.js:796`).
- Scenario: a staff or read-only user runs `JSON.stringify(S.products.map(p=>p.costRate))` in the console, or reads `ssj_cache`, and sees every cost price, Girvi loan and supplier bill.
- Business impact: R26's "owner only sees profit" is a display rule. Margin is the most sensitive number in a jewellery shop.
- Fix: the "Phase 2" design in `docs/ROLE-CHECK-DESIGN.md` (strip on GET, merge on PUT). Until then, say plainly in sales material that staff logins are trusted.

**P1-3. Even in `enforce`, large parts of the shop file are unprotected.**
- Where: `role-check.ts`. It has rules for sales, products, Day Book, rates, counters and a few protected keys. Everything else has only the per-save shrink guard (`SHRINK_MAX_FRACTION = 0.2`, line 26, loop at 380).
- Confirmed gaps by reading the code:
  - `customers`, `girvi`, `orders`, `purchases`: any field may be edited by staff (Girvi principal, interest rate, redeemed flag; purchase amounts; customer phone). Deletion is limited to under 20% **per save**, so five saves remove about two thirds. Lists under 5 items are not guarded at all.
  - `auditLog`: no rule. Staff can delete or rewrite past audit entries, which removes the trail other checks rely on.
  - Products: staff cannot delete or change cost/metal, but can change `qty`, `weight`, purity and price. A piece can be zeroed out of stock to hide a loss.
  - `dayBook.opening` and existing close figures (R36 queue F4, and the "manager rewrites a close" gap).
  - Refund item indices and money fields such as `stoneCost` (R36 queue F2, F3).
- Fix: before `enforce`, switch from "deny known bad changes" to "allow known good changes" per top-level key for non-owners (R36 queue section E). Make `auditLog` append-only. Count list shrink over a time window, not per save.

### P2

**P2-1. The device PIN belongs to the shop, not the user.**
- Where: `_PIN_KEY()` is `'ssj_pin::' + shopId` (`js/04-orders-detail.js:1061-1067`). `_pinUnlockApp()` (`:1389`) resumes whoever is signed in.
- Scenario: the owner signs in on the shared counter phone and walks away. After the 5-minute lock, a staff member who knows the counter PIN unlocks it and is now the owner (profit, exports, delete, staff management).
- Workaround: owner signs out on shared devices.
- Fix: scope the PIN key by user id as well, and show the signed-in name on the PIN screen.

**P2-2. No account recovery today.**
- Where: `auth-gateway` `request-password-reset` refuses with 503 while `RESEND_API_KEY` is unset (deliberately postponed, `HANDOFF.md` WAITING ON TANISH).
- Scenario: an owner forgets the password. There is no self-service path; only a manual database edit by Tanish.
- Fix: set the mail secrets before the first paying shop, or document a manual recovery procedure.

**P2-3. Open signup writes into one platform-wide array.**
- Where: `auth-gateway` signup (`:451`). No captcha, no email check, no rate limit. `users` and `shops` are single JSON arrays read on every login and every `store-proxy` call (`resolveTenant`).
- Scenario: a script creates thousands of shops. Every login and every save for every shop slows down; an email can be squatted before the real jeweller signs up.
- Fix: rate-limit signup per IP/email, or make signup invite-only (you onboard shops by hand anyway).

**P2-4. A session cannot be ended from the server.**
- Where: token in `localStorage` (`js/05-auth-login.js:112`), 6 h life (`auth-gateway:85`). Sign-out only deletes the local copy.
- Scenario: a copied token keeps working for up to 6 h after sign-out. Only a password change or removing the user ends it.
- Fix: bump `sessionVersion` on sign-out (one call), or accept and document.

### P3

- **P3-1. "Must change password" is checked only in the browser.** A staff login with the temporary password gets a full token (`auth-gateway` login; client check at `js/05-auth-login.js:48`). Owner knows that password until it is changed. Fix: refuse `store-proxy` while `mustResetPassword` is true.
- **P3-2. GSTIN is validated only in the browser.** `update-shop` (`:560-566`) accepts any text from owner or manager. A wrong GSTIN prints on every invoice. Fix: same 15-character check on the server.
- **P3-3. `razorpay-webhook` writes the `shops` array without compare-and-swap** (`razorpay-webhook/index.ts:113`). It is unused, but if it ever fires it can overwrite a concurrent signup or shop edit. Fix: use `auth_store_cas_write`, or delete the function since billing is outside the app.
- **P3-4. Login and update-shop return the shop's `rowKey` to every role** (`auth-gateway:447`). Not a bearer secret any more, but it is the key the webhook trusts. Fix: strip it from responses.
- **P3-5. `email-status` needs no login** (`auth-gateway:797`) and returns the sender address. Low.
- **P3-6. Login audit IP comes from `x-forwarded-for`**, which the caller can set (`auth-gateway:360`). Log only; nothing decides on it.
- **P3-7. Device-side PIN throttle lives in `localStorage`.** Anyone with developer tools can clear it, but the same person can read the token directly. Known and accepted in code comments.

## Business logic defects

- Discount limits (staff 5 %, manager 15 %) are enforced in the browser and, only in `enforce` mode, on the server. Today a staff member can save any discount.
- "Staff cannot see Girvi" and "karigar names are owner-only" are display rules only (P1-2).
- Day close: staff and manager limits exist on the server but are log-only (P1-1).

## Data integrity risks

- Whole-blob writes from any writing role (P1-1); history keeps only a short window.
- Audit log is not append-only (P1-3).
- Per-save shrink guard can be repeated (P1-3).

## Security risks (summary)

| Risk | Severity |
|---|---|
| Service-role key possibly leaked, not rotated | P0 (unverified) |
| Server role check not enforced | P1 |
| Every role receives full shop data | P1 |
| Role check gaps even under `enforce` | P1 |
| PIN shared by every user of a shop on a device | P2 |
| No server-side sign-out | P2 |
| Cross-shop access | None found |

## Earlier reviews: confirmed, fixed, new

`TO-CLAUDE-CODE-R37.md` is **not in the repository** (not on any remote branch either). It probably lives only on Tanish's PC. I could not compare against it line by line. I compared against `docs/R36-FIX-QUEUE.md`, `docs/ROLE-CHECK-DESIGN.md` and `docs/SECURITY-REVIEW-2026-09-14.md` instead.

- **Confirmed, still open:** R36 queue F1-F4 (blockers before `enforce`), F5-F8, section C items; ROLE-CHECK-DESIGN "still open" list (staff Day Book edits, repeatable shrink, manager rewrites a close); Phase 2 GET leak; service-role key retirement.
- **Confirmed fixed (verified in code):** client-chosen tenant key (v5 session tokens); stale token after removal (live user lookup); stale token after password change (`sessionVersion`); client-side-only login throttle (now server, with SQL tests); reset code in logs; stored script in shop name; `auth_store` lost updates (CAS, except the webhook, P3-3); "1234" default PIN and the abandoned change-PIN flow; Forgot PIN now needs the account password; role-check crash no longer waves a save through; `__proto__` bill id.
- **New in this audit:** P1-3 parts on `auditLog`, staff product qty/weight edits and Girvi/purchase field edits; P2-1 PIN per shop not per user; P2-3 open signup into the global array; P2-4 no server sign-out; P3-1, P3-2, P3-3, P3-4.

## Missing tests

- No test that a staff save rewriting `auditLog`, Girvi fields or product `qty` is refused (it is not).
- No test of the PIN being bound to the signed-in user.
- No test that `store-proxy` refuses a token while `mustResetPassword` is set.
- R36 queue section F tests are still owed.
- `tests/e2e/auth.spec.js` exists but needs the live backend.

## Reproduction steps (synthetic only; do not run on a real shop)

1. P1-1: on the E2E shop `77c4aefe`, sign in as a staff test user, run `S.customers = S.customers.slice(0, Math.ceil(S.customers.length*0.81)); saveData();` in the console. With `ROLE_CHECK_MODE=log` the save lands; repeat to shrink further. Under `enforce` the same repeat still lands.
2. P1-2: as a staff test user, run `S.products.map(function(p){return p.costRate;})` in the console. Costs are listed.
3. P1-3: as staff, `S.auditLog = []; saveData();` No rule refuses it in any mode.
4. P2-1: on one browser, sign in as the owner, set PIN 1111, wait 5 minutes. Enter 1111: the owner session opens. The same PIN is used for any other user of that shop on that browser.

I did not run these: they need the live backend and a staff test login.

## Recommended fixes (not implemented)

1. Finish the service-key retirement (PR 6) this month.
2. Close R36 F1-F4, add `auditLog` append-only, a per-key allowlist for non-owners, and a time-window shrink guard; deploy `store-proxy` in `log`, read the logs, then `enforce`.
3. Bind the PIN to the user id.
4. Set the reset-email secrets before the first paying shop.
5. Rate-limit or close open signup.
6. Server sign-out (bump `sessionVersion`), server `mustResetPassword` gate, server GSTIN check.
7. Later: Phase 2 strip-on-GET so staff never receive costs.

## Files and functions reviewed

- `supabase/functions/store-proxy/index.ts` (all), `role-check.ts` (all)
- `supabase/functions/auth-gateway/index.ts` (all routes)
- `supabase/functions/razorpay-webhook/index.ts` (all)
- `supabase/migrations/001`, `002` (`store_cas_write`), `013`, `014`, `015` (grants and history)
- `js/05-auth-login.js`: `saasLogin`, `saasSetSession`, `saasGetSession`, `_clearDeviceSession`, `saasLogout`, `saasForceLogout`, `saasRequireReauth`, `saasReauthSubmit`, role helpers 716-800, `saveShopProfile`
- `js/04-orders-detail.js`: PIN module 1050-1570, `saveCache`
- `js/01-sync-core.js`: inactivity timer 3126-3140
- `docs/R36-FIX-QUEUE.md`, `docs/ROLE-CHECK-DESIGN.md`, `HANDOFF.md` (NOW, WAITING ON TANISH, newest 3 LOG entries)

## Unverified areas

- Live settings: actual `ROLE_CHECK_MODE`, deployed function versions, whether the leaked key is live, Supabase advisors / RLS on the live project.
- `npm run test:e2e` (no backend access, no test env file).
- Real phones; the PIN and auto-lock were read, not clicked through.
- `TO-CLAUDE-CODE-R37.md` (not in the repo).
- Every individual `ownerGate`/`guardWrite` call site in `js/` (sampled, not exhaustive). Client gates do not change the verdict, because the server is the boundary.

## Test commands and actual results

Run on this cloud machine, `TZ=Asia/Kolkata`, branch off `main` `cb80675`. `npm install` in the root and `checks/` (both gitignored); `sucrase` installed globally for the edge-function tests.

| Command | Result |
|---|---|
| `node --check js/*.js` (13 files) | all ok |
| `node tests/regression.test.js` | 586 passed, 0 failed |
| `node tests/karigar-v2.test.js` | 344 passed, 0 failed |
| `node tests/karigar-ledger-client.test.js` | 91 passed, 0 failed |
| `node tests/edge-functions.test.js` (with `SUCRASE_PATH`) | 94 passed, 0 failed |
| `node tests/role-check.test.mjs` | 50 passed, 0 failed; 1131 replay flows, 2543 fuzz operations |
| `node tests/sql-kg-ledger.test.mjs`, `sql-store-history`, `sql-auth-store-cas`, `sql-login-throttle`, `sql-rls-auto-enable`, `sql-inv-counter-floor` | all exit 0 |
| `checks/*.js` (10 scripts, `scope.js` before `handlers.js`) | all exit 0 |
| `npm run test:e2e` | **not run** (no backend, no `.env.test`) |

Note: these passing tests prove the rules that exist work as written. They do not cover the gaps in P1-3 or P2-1.

## Final verdict

**CONDITIONALLY READY.**

- Trusted-shop pilot: **safe**, if the owner trusts every login, signs out on shared devices, and the service key is retired.
- Commercial production with staff accounts: **not safe** until P0-1, P1-1, P1-3 are closed. P1-2 must at least be disclosed to shops.
