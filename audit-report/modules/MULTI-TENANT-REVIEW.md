# JewelOS: Multi-tenant SaaS architecture review

- **Date:** 2 Dec 2026
- **Code reviewed:** `main` at `cb80675` (build 78, includes PR #7, #9, #11). Read-only audit.
- **Scope:** section 1 (shared rules) + section 14 (multi-tenant architecture) of Tanish's review prompts.
- **Method:** read every file in `supabase/functions/` and `supabase/migrations/`, the client's session, cache and sync code, and the earlier reviews. Ran the repo's own server and SQL tests and one new probe of the role rules with synthetic data. No live endpoint was called. No app code was changed.

---

## Plain-words summary (for Tanish)

- **One shop cannot see or change another shop's data.** This is the most important multi-tenant property, and the code gets it right. The server works out which shop you belong to from your signed login token. The browser never gets to name the shop. Every database table is locked, and every database function is closed to the public.
- **Inside one shop, a staff login is still far too powerful.** The server check that should stop staff from changing what they shouldn't is switched to "log only". So any staff or manager login can rewrite the whole shop: delete bills, edit Girvi loans, wipe the audit trail. Even when that check is switched on, it does not yet cover Girvi, customers, purchases, karigars or the audit logs. A test run in this audit proved that.
- **Staff and read-only logins download everything.** That includes cost prices, purchase bills, karigar names and every customer's details. The app hides these on screen, but the data is on the phone.
- **All shops share one "accounts" record.** Every user and every shop on the platform live in two big lists. One shop can make those lists very large, because nothing limits staff count or name length. That would slow down or break login and saving for every other shop.
- **There are no real backups yet.** The server keeps only 3 recent copies of each shop. If a bad save goes unnoticed for a day, it cannot be undone.

**Verdict: CONDITIONALLY READY for a trusted-shop pilot. NOT READY for commercial production.**

- **Pilot is fine if:** the shop's owner is the only login, or the staff are family or fully trusted. Also, take a manual backup before the pilot starts, and run a daily backup for as long as the pilot lasts.
- **Before you sell to strangers:** fix MT-1 to MT-6 below.

---

## Executive verdict

| Question | Answer |
|---|---|
| Can shop A read shop B's data? | **No.** No path found (details in "What is solid"). |
| Can shop A write shop B's data? | **No** through `store-proxy`, the ledger or the counters. One narrow cross-tenant *loss* path exists through the shared `auth_store` arrays (MT-7). |
| Can a staff login exceed its role inside its own shop? | **Yes, fully.** `ROLE_CHECK_MODE=log` (MT-1), and the rules have gaps even under `enforce` (MT-2). |
| Can one tenant hurt the others' availability? | **Yes.** Through the shared `auth_store` rows (MT-5) and open signup (MT-6). |
| Can a shop recover from a bad save? | **Only within about 24 hours** (`store_history`), and there is no off-database backup (MT-4). |

**CONDITIONALLY READY** (trusted pilot) / **NOT READY** (commercial production).

---

## Module scope and architecture

```
Browser (ES5 PWA)                 Supabase Edge Functions (service_role)         Postgres (RLS on, anon revoked)
------------------                -----------------------------------------      ------------------------------
login / signup  ----------------> auth-gateway  --(mutateBlob CAS)-------------> auth_store: row 'users' = ALL users (JSON array)
  stores sessionToken in                                                                     row 'shops' = ALL shops (JSON array)
  localStorage (AUTH_KEY)                                                         auth_store_history
GET/PUT shop, counters, kg_* ---> store-proxy                                    store: one row per shop, id = rowKey (UUID),
  header x-session-token           verifySession (HMAC, exp)                            data = whole shop JSON blob, _v counter
                                   resolveTenant: reads BOTH auth_store rows,      store_history (3 snapshots + 24 h anchor)
                                     userId -> shopId -> rowKey (server side)      counters (id = rowKey_name)
                                   checkRoleWrite (log | enforce | off)            kg_journal / kg_journal_line / kg_labour_line
                                   store_cas_write / increment_shop_counter /      kg_shop_setting, kg_ledger_flag
                                   kg_post_journal ... all with p_shop_id=rowKey   login_attempts, login_throttle, password_reset_tokens
Razorpay (unused) --------------> razorpay-webhook: raw UPDATE of auth_store 'shops'   payment_events
```

- **Tenant key:** `shops[].rowKey`, a random UUID made at signup (`auth-gateway/index.ts` signup). The browser never sends it. `store-proxy` resolves it from the token (`store-proxy/index.ts:264-290`).
- **Identity:** custom HMAC session token `{userId, shopId, role, sessionVersion, exp}`, 6 h life. Supabase Auth is not used.
- **Role:** read from the user's *current* record on every request, not from the token (`index.ts:274-289`).
- **Per-shop data:** one JSON blob, written whole on every save with compare-and-swap on `_v` (`002_atomic_transactions.sql`).
- **Platform data:** two JSON arrays in `auth_store`, shared by all tenants (`008` header explains why).

---

## What is solid (do not "fix" these)

- **No client-chosen tenant.** `store-proxy` ignores any shop key from the browser. The rowKey comes from `auth_store` via the token's `shopId`, and the user must still belong to that shop (`index.ts:274-275`). A non-UUID rowKey (the old shared `main`) is refused (`index.ts:286`).
- **Token checks are correct.** `crypto.subtle.verify` (constant time), `exp` in milliseconds, `sessionVersion` compared on both sides. A removed user is cut off on their next request (`index.ts:274-279`).
- **Every table is default-deny.** RLS on and anon/authenticated revoked on `store`, `auth_store`, `counters`, `login_attempts`, `login_throttle`, `password_reset_tokens`, `payment_events`, `auth_store_history`, `store_history`, all `kg_*` tables (migrations 001, 002, 008, 009, 010, 012, 013).
- **Every callable function is closed to PUBLIC.** That includes `rls_auto_enable` (015). `sql-rls-auto-enable` and `sql-login-throttle` prove anon is refused.
- **Ledger is shop-scoped end to end.** `unique (shop_id, op_id)`; reversals look up `where id = p_reverses_id and shop_id = p_shop_id` (`011:235`); balances and lists filter on `shop_id`. Shop A cannot reverse or read shop B's journal.
- **Counters are keyed `rowKey_counter`** and the name is allow-listed (`index.ts:42-44, 439`).
- **Device cache is tagged with the shop** and rejected for any other shop (`js/04-orders-detail.js:796, 1001-1006`). It is cleared at sign-out along with the outbox, PIN, invoice pool and ledger-flag keys (`js/05-auth-login.js:158-172`).
- **CORS** is an allow-list, anchored regex for localhost (`index.ts:153-171`).
- **`auth_store` writes are CAS'd** and refuse to drop more than one record per write (`008:150-156`).

---

## Findings

Severity: P0 = cross-shop exposure / catastrophic loss; P1 = serious security or business break; P2 = important, has workaround; P3 = minor.

### Critical (P0)

None confirmed.

### High (P1)

**MT-1. Server-side role check is not enforced; any staff or manager login can rewrite the whole shop.** *Confirmed (code). Already known; still open.*
- Where: `supabase/functions/store-proxy/index.ts:66` (`ROLE_CHECK_MODE` defaults to `log`), `:392-406` (log mode only prints, then writes); live `store-proxy` v19 runs `log` (HANDOFF, WAITING ON TANISH).
- Failure: a staff user opens devtools and PUTs a blob with sales removed, Girvi principal changed or the audit log emptied. `store_cas_write` saves it. The client role gates (`isOwner`, `guardWrite`) are not a defence.
- Also: the check is skipped when `cur._v !== expectedVersion` (`:396`) and fails open on any exception in the read (`:403-405`). Under `enforce` the second point matters: a deliberately slow or failing read lets a write through.
- Fix (not done): finish `docs/R36-FIX-QUEUE.md` A-B, read the log-mode baseline, then set `enforce`. Make the "could not read current blob" path refuse non-owner writes instead of allowing them.

**MT-2. Even under `enforce`, the role rules do not cover Girvi edits, customers, purchases, karigars or the audit trail.** *Confirmed by test. Partly new.*
- Where: `role-check.ts:369-452` checks protected keys, list shrink (20 %), rates, Day Book, entries, products, invoice numbers and sales only.
- Probe (synthetic blob, `checkRoleWrite('staff', cur, next)`):

  | Staff change | Result |
  |---|---|
  | `auditLog` 100 entries to 0 | ALLOWED |
  | `activityLog` and `stockMovements` emptied | ALLOWED |
  | Girvi principal 50,000 to 500 | ALLOWED |
  | Girvi loan marked `released` | ALLOWED |
  | New purchase added (owner-only module) | ALLOWED |
  | All 6 karigars deleted | ALLOWED |
  | `kgLedger` emptied | ALLOWED |
  | Customer balance set to -1,00,000 | ALLOWED |
  | One of 6 Girvi loans deleted (under 20 %) | ALLOWED |
  | `paidUntil` changed (protected key) | REFUSED `protected_key` |

- Impact: a dishonest employee can release a pledged item's loan or cut its principal, then erase the audit trail that would show it. Girvi is money held against customers' gold.
- Known part: `docs/ROLE-CHECK-DESIGN.md:75` already lists "repeated saves can empty a list 19 % at a time". The content-edit gaps above are not in that list.
- Fix (not done): for non-owners, make `auditLog`, `activityLog`, `stockMovements`, `kgLedger` append-only; owner-only for `purchases`, `suppliers`, `karigars` and karigar fields; for `girvi`, allow only the fields the client's staff flows change (new loan, interest payment) and refuse principal/rate/status edits except through the release flow's exact shape.

**MT-3. Staff, manager and read-only logins download the entire shop, including owner-only data.** *Confirmed (code). Matches R37's "role leaks" class.*
- Where: `store-proxy/index.ts:350-367` returns `rows[0]` unfiltered for every role in `CAN_READ`; the client then caches it in `ssj_cache` (`js/04-orders-detail.js:796`).
- Failure: a read-only login calls the GET in devtools (or reads `localStorage.ssj_cache`) and sees cost prices (`costRate`, `costSnap`), purchase bills and suppliers, karigar names and payments, profit inputs and full customer KYC. CLAUDE.md marks karigar names and purchases owner-only.
- Fix (not done): strip owner-only keys server-side for non-owner GETs. On a non-owner PUT, copy those keys back from the stored blob into the incoming blob before `store_cas_write`, keeping the `_v` check as is, so a staff save can neither erase nor change them. This is the blob design's hardest limit (CLAUDE.md: "per-module permissions cannot be fixed incrementally").

**MT-4. No backup, and server history keeps only about 24 hours.** *Confirmed (code + HANDOFF). Known, deliberately postponed.*
- Where: `014_history_anchor_and_accrual_owner_only.sql` keeps the newest 3 snapshots plus the oldest one from the last 24 h. A snapshot is taken only on a >20 % shrink or once per 6 h. HANDOFF says backups (`tools/backup-store.js`) are postponed to launch day; the Free plan has no database backups.
- Failure: with MT-1/MT-2, a bad edit that does not shrink a list (Girvi principal, a log wipe) may never be snapshotted. After 24 h the last good copy rolls off. Nothing outside the database holds a copy.
- Fix (not done): turn on the daily backup before the first paying shop, not on launch day.

### Medium (P2)

**MT-5. One tenant can slow or break login and sync for every tenant (shared `auth_store` arrays).** *Confirmed (code). New.*
- Where: every `store-proxy` request reads both full `auth_store` rows (`index.ts:268-269`), and that includes every user's password hash and salt. Every auth write rewrites a whole array (`auth-gateway` `mutateBlob`).
- No limits: `add-staff` has no cap on staff per shop and no length cap on `name`/`email`; `update-shop` has no length cap on `name`, `city`, `phone`, `gstin`, `locale` (only a `<`/`>` check).
- Failure: one owner, or one stolen owner token, adds thousands of staff or a multi-MB shop name. Every request from every shop then downloads and parses that row. Every signup and staff change contends on one CAS row (5 retries, then a 500).
- It also does not scale: per-request work grows with *total* users on the platform, not with the shop's own size.
- Fix (not done): length limits and a per-shop staff cap now (small, server-only). Later, one row per user/shop (`docs/auth-store-cas-audit-design.md` option A) or a lookup that selects only the needed records.

**MT-6. Signup is open and unthrottled, with no email check.** *Confirmed (code). New.*
- Where: `auth-gateway/index.ts` signup route has no throttle, no captcha and no email verification, unlike login and reset. Each signup appends to both shared arrays. A lost race leaves an orphan shop (comment: "ponytail: orphan shops").
- Failure: a script makes thousands of shops (feeds MT-5). Someone can also register a real jeweller's email first, or an owner can `add-staff` it, which blocks that jeweller's own signup ("Account already exists").
- Note: billing is outside the app (HANDOFF 9 Sep), so self-signup may not be needed at all.
- Fix (not done): throttle signup by IP and email, or turn it off and let Tanish create shops.

**MT-7. `razorpay-webhook` rewrites the platform-wide shops list without CAS.** *Confirmed (code). Known (14 Sep review #7, "left as is").*
- Where: `razorpay-webhook/index.ts:103-113`: select the `shops` array, change one entry, `update` the whole array. No version check.
- Failure: a signup or `update-shop` that lands between line 103 and line 113 is overwritten. A new shop's record disappears, and its owner gets "Shop not found for this account" at login. Also the event id fallback includes `Date.now()` (`:70`), so a retried event without an id is processed twice.
- Likelihood is low (Razorpay is parked), but the function is still deployed and reachable.
- Fix (not done): undeploy it, or switch it to `auth_store_cas_write`.

**MT-8. Subscription expiry is enforced only in the browser.** *Confirmed (code). Known and accepted (`js/04-orders-detail.js:2045-2047`).*
- Where: `store-proxy` never reads `paidUntil`.
- Failure: an expired shop keeps saving through the API, or through an old cached build. This is a revenue issue, not a data-safety one.
- Fix (not done): in `resolveTenant`, refuse PUT (allow GET) when `paidUntil` plus grace has passed.

### Low (P3)

- **MT-9. A manager can change shop name, GSTIN and phone.** `auth-gateway` `update-shop` allows `manager`, but the header comment says owner only. GSTIN prints on tax invoices. Decide which one is meant.
- **MT-10. Sign-out does not revoke the token.** A copied token keeps working up to 6 h after sign-out. Only a password change bumps `sessionVersion`. Tokens live in `localStorage`, and CSP is `Report-Only` with `'unsafe-inline'` (`_headers`), so any stored XSS equals session theft. This is known (14 Sep review #2/#3).
- **MT-11. Base tables are not in migrations.** `store` and `auth_store` are never `create table`d in `supabase/migrations/`, so a fresh environment cannot be rebuilt from the repo. Production grants on those two tables cannot be proven from code.
- **MT-12. Sentry runs `tracesSampleRate: 1.0`** (`index.html:10`). Replays are masked, but default breadcrumbs (console, fetch URLs) still go to a third party. Low risk; worth a `beforeSend` scrub.

---

## Business-logic defects

- MT-2: Girvi principal, status and customer balances can be changed by staff with no server rule. These are money owed to and by the shop's customers.
- MT-8: shops can keep working after `paidUntil`.

## Data-integrity risks

- MT-1/MT-2/MT-4 together: undetectable, unrecoverable edits by a non-owner.
- MT-7: cross-tenant lost update of the shops list.
- One blob per shop: every save rewrites 0.5-3 MB (`index.ts:361`), two devices conflict on every concurrent save (409, then retry), and the history trigger copies the whole blob. This is acceptable at pilot size; it is the main scaling limit after that.

## Security risks

- MT-1, MT-2, MT-3 (inside one shop). MT-5, MT-6 (availability across shops). MT-10.

---

## Comparison with earlier reviews

`TO-CLAUDE-CODE-R37.md` is **not in the GitHub repo** (no branch has it). It is probably only on Tanish's PC, so this audit could not read it. R37 rows below are matched by its summary in project memory ("HIGH money bugs + role leaks").

| Earlier finding | Status on `main` today |
|---|---|
| 14 Sep #1 reset-code guessing | **Fixed** (003, guess cap, server throttle) |
| 14 Sep #2 stored XSS to owner session | Mitigated (`<`/`>` refused in names); CSP still report-only (MT-10) |
| 14 Sep #3 sessions not revocable | **Fixed** for removal and password change; not for sign-out (MT-10) |
| 14 Sep #4 staff can wipe whole shop | **Still open** (MT-1, MT-2); history added (013/014), backup not (MT-4) |
| 14 Sep #6 account records lose writes | **Fixed** for `auth-gateway` (008); still open in `razorpay-webhook` (MT-7) |
| 14 Sep #7 webhook still deployed | **Still open** (MT-7) |
| 14 Sep #9 shop copy left on device | **Fixed** (sign-out clears cache and all shop-scoped keys) |
| R36 queue F1-F8 (role-check before enforce) | **Still on hold** at Tanish's word; not re-reviewed here |
| R37 role leaks | **Confirmed** at the server: MT-3 (full blob to every role) |
| R37 money bugs | Not in this module's scope (separate sales/Girvi threads) |
| **New in this audit** | MT-2 content-edit gaps, MT-5, MT-6, MT-9, MT-11, MT-12 |

Migrations 016/017 (`claude/phase0-remediation`) are not on GitHub either, so they were not reviewed.

---

## Exact reproduction steps (synthetic only)

1. **MT-2 (no backend needed):** run the probe below from the repo root with Node 22.
   ```js
   // save as /tmp/rc-probe.mjs, run: node /tmp/rc-probe.mjs
   import { checkRoleWrite } from '<repo>/supabase/functions/store-proxy/role-check.ts';
   const cur = { _v: 5, rates: {}, dayBook: { closes: [], reopens: [] }, sales: [], products: [],
     girvi: [1,2,3,4,5,6].map(i => ({ id: i, principal: 50000, status: 'active' })),
     auditLog: Array.from({ length: 100 }, (_, i) => ({ ts: i })) };
   const next = structuredClone(cur);
   next.girvi[0].principal = 500; next.auditLog = [];
   console.log(checkRoleWrite('staff', cur, next));   // prints null = allowed
   ```
2. **MT-1 / MT-3 (needs the E2E test shop `77c4aefe` and a staff login on it; Claude Code on Tanish's PC only):** sign in as staff, then in devtools call the same `fetch` the app uses for the GET (`js/01-sync-core.js:97`). The response contains `purchases`, `karigars` and product `costRate`. For MT-1, PUT it back with one sale removed: under `log` it saves.
3. **MT-5 (test project only, never production):** as the test owner, call `add-staff` with a 100 KB `name`. Watch every `store-proxy` call's latency grow.

## Recommended fixes, in order (none implemented)

1. MT-4: start the daily backup now (no code; Tanish's decision already made, only the date moves).
2. MT-5 + MT-6: length caps, staff cap and signup throttle in `auth-gateway` (one small server change).
3. MT-7: undeploy `razorpay-webhook`.
4. MT-1 + MT-2: finish R36 queue, add the Girvi/log/purchase/karigar rules, read the log baseline, switch to `enforce`.
5. MT-3: owner-only keys stripped from non-owner GETs.
6. MT-8, MT-9, MT-10, MT-11, MT-12 when convenient.

## Missing tests

- No test sends a non-owner save that edits a Girvi loan, purchases, karigars or the logs (MT-2). `role-check.test.mjs` covers sales, rates, Day Book and products.
- No test checks what a non-owner GET returns (MT-3).
- No test of `auth-gateway` input sizes or signup rate (MT-5, MT-6).
- No test of `razorpay-webhook` (MT-7).
- No cross-tenant test that runs two shops' tokens against the same functions. The design makes it unlikely to break, but nothing guards a future regression.

---

## Files and functions reviewed

- `supabase/functions/store-proxy/index.ts`: `verifySession`, `resolveTenant`, GET / PUT / POST handlers, `checkKgJournal`.
- `supabase/functions/store-proxy/role-check.ts`: `checkRoleWriteInner`, `checkRoleWrite`, constants.
- `supabase/functions/auth-gateway/index.ts`: all routes, `mutateBlob`, `loadActor`, token and device-token code.
- `supabase/functions/razorpay-webhook/index.ts`: whole file.
- `supabase/migrations/001`-`015`: tables, RLS, grants, every `security definer` function.
- `js/00-config-state.js` (`shopScopedKey`, `SB_HEADERS`), `js/01-sync-core.js` (request headers), `js/04-orders-detail.js` (`saveCache`, `loadCache`, subscription guard), `js/05-auth-login.js` (session storage, `_clearDeviceSession`, role helpers), `index.html` (Sentry), `_headers` (CSP).
- `HANDOFF.md` (NOW, WAITING, newest 3 LOG), `docs/R36-FIX-QUEUE.md`, `docs/ROLE-CHECK-DESIGN.md`, `docs/SECURITY-REVIEW-2026-09-14.md`.

## Unverified areas

- **Live database state:** whether production grants, RLS and functions match the migrations. No advisors, SQL or live endpoint were run.
- **Live function versions:** whether deployed `store-proxy` v19 equals `main`'s file (HANDOFF says main has R36 rules not yet deployed).
- **`razorpay-webhook` with no `RAZORPAY_WEBHOOK_SECRET` set:** behaviour depends on the runtime (likely a 500 on key import). Not tested.
- **R37 report contents** and the `claude/phase0-remediation` branch (migrations 016/017): not on GitHub.
- **e2e suite:** not run. This cloud session cannot reach the backend and has no test env file.
- **Real-world size limits:** the Edge Function body limit and the timing of MT-5 were reasoned from code, not measured.

## Test commands and actual results

Run in this cloud session on `main` `cb80675`, Node 22.23.5, after `npm ci`:

| Command | Result |
|---|---|
| `node tests/role-check.test.mjs` | 50 passed, 0 failed (1131 replay flows, 2543 fuzz ops) |
| `node tests/edge-functions.test.js` (with `SUCRASE_PATH` set to a scratch install) | 94 passed, 0 failed |
| `TZ=Asia/Kolkata node tests/regression.test.js` | 586 passed, 0 failed |
| `node tests/sql-auth-store-cas.test.mjs` | exit 0 |
| `node tests/sql-kg-ledger.test.mjs` | exit 0, "all passed" |
| `node tests/sql-store-history.test.mjs` | exit 0, "all passed" |
| `node tests/sql-login-throttle.test.mjs` | exit 0 (anon refused execute) |
| `node tests/sql-rls-auto-enable.test.mjs` | exit 0 (anon refused after 015) |
| `node tests/sql-inv-counter-floor.test.mjs` | exit 0 |
| MT-2 probe (above, 10 synthetic staff saves) | 9 ALLOWED, 1 REFUSED (`paidUntil`) |
| `npm run test:e2e` | **not run** (no backend access, no test env file) |
| `check.bat` | **not run** (Windows script; no app code changed, so the equivalent Node tests above were run instead) |

---

## Final verdict

**CONDITIONALLY READY** for a trusted-shop pilot. Conditions: owner-only or fully trusted staff logins, a manual backup taken before the pilot, and a daily backup for the whole pilot (server history keeps only about 24 hours).

**NOT READY** for commercial production. Shop-to-shop isolation is sound. But inside a shop, staff can silently change money records and erase the trail (MT-1, MT-2, MT-4). One tenant can also degrade the platform for all others (MT-5, MT-6).
