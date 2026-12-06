# HANDOFF — read this first, write to it last

> Older LOG entries: `docs/handoff-archive/` (newest file `HANDOFF-LOG-through-2026-11-14.md`, moved 20 Nov 2026) and `docs/HANDOFF-ARCHIVE.md`.

Two Claudes work on JewelOS and they cannot see each other:

- **Claude Code** lives in this folder. It has the code and git. It cannot see Tanish's
  memory, the `jewelos-brain` folder, the Control Room, or the live database.
- **Cowork** (the chat) has the live Supabase and Gmail, the Control Room, the brain
  folder and memory. It can read and write this folder through the device bridge.

This file is the only thing both of them read. If it isn't written here, the other side
does not know it. A commit message is not enough — Cowork does not read git log by habit,
and Claude Code does not read the brain folder at all.

**Claim the NOW line before you start, release it when you stop, and append a LOG entry
before you hand back.** End every entry with `→ FOR COWORK:` / `→ FOR TANISH:` (or
`→ FOR CLAUDE CODE:` from Cowork's side) — "nothing" is a valid, required answer, not an
omission. Read the WHOLE file before writing, not just NOW — this file has twice been
partly clobbered by a session saving from a stale copy (1 Oct, two separate incidents);
re-open it immediately before you write and confirm your entry is still there after.

---

## NOW — who is working, on what

> **Nobody (karigar Close-sheet test fix merged into main via PR #5, 1 Dec, NOT deployed; see 252nd entry).** Previous: **Nobody. batch77 is LIVE (Version ID `a51b34a1-f2fb-4187-b5e7-f75dbe0c2fd4`, tag `batch77-live`) and branch `claude/yoo-7f546b` is merged into main and PUSHED to GitHub (origin/main `0c1302a`, 21 Nov); see the 250th entry.** Previous: **Nobody. batch77 LIVE on the Cloudflare worker (Version ID `a51b34a1-f2fb-4187-b5e7-f75dbe0c2fd4`, commit `1bf8e20` on branch `claude/yoo-7f546b`, tag `batch77-live`).** Previous: **Nobody (Tanish's 14-item list built, not yet deployed; see 248th entry).** Previous: **Nobody (F1 Girvi extra-interest switch built, uncommitted, NOT deployed; see 246th entry).** Previous: **Nobody (batch76 deployed and verified live; see 245th entry).** Previous: **Nobody (R34 merged into local main, NOT deployed; see 244th entry).** Previous: **Nobody (R34 done on branch `claude/r30-role-fixes`, committed, NOT merged, NOT deployed; see 243rd entry).** Previous: **Nobody (R33 done on branch `claude/r30-role-fixes`, committed, NOT merged, NOT deployed; see 242nd entry).** Previous: **Nobody (R32, see 241st entry).** Previous: **Nobody (R30 done on branch `claude/r30-role-fixes`, see 240th entry; merged into local main 18 Nov, NOT deployed).** Previous: **Nobody. batch75 LIVE on the Cloudflare worker since 15 Nov (Version ID `37cdfcaf-44aa-4480-97cc-5d29bd37d58a`, commit `c1a9d7e`, tag `batch75-live`, rollback tag `batch74-live` if present else commit `972033d`); see the 237th entry. `store-proxy` v19 in `ROLE_CHECK_MODE=log`, migration 015 applied.** Older note: (R29 code + tests on branch `claude/r29-role-check`, see 230th entry; NOT deployed. batch74 LIVE since 14 Nov, see 229th entry; R28 done, see 227th entry; previous: R27 done, see 226th entry; previous: e2e run of 14 Nov finished, see 224th entry.) batch72 LIVE on the Cloudflare worker since 13 Nov 14:00 IST (Version ID `0560efd4-58b2-4cee-8627-95950dbc39d6`, tag `batch72-live` on `e489ea9`). `main` = `kg-always-on` + the batch72 bump; NOT pushed to GitHub. The new Karigar module is ON for every shop (no switch). No migration, ledger flag `kgLedgerOn` still OFF everywhere. WAITING on Tanish: phone check on shop `3720af09` (see the 218th entry), e2e (needs the test env file). Previous: **Nobody (R36 merged into LOCAL main as `b1bc96f`, NOT pushed, NOT deployed, `ROLE_CHECK_MODE` untouched; fix queue on hold, see `docs/R36-FIX-QUEUE.md` and the 249th entry).** Previous: **Nobody (R35 tooling merged into LOCAL main as `7acebcd`, NOT pushed, NOT deployed; see 246th entry).** Previous: **Nobody (batch76 deployed and verified live; see 245th entry).** Previous: **Nobody (R34 merged into local main, NOT deployed; see 244th entry).** Previous: **Nobody (R34 done on branch `claude/r30-role-fixes`, committed, NOT merged, NOT deployed; see 243rd entry).** Previous: **Nobody (R33 done on branch `claude/r30-role-fixes`, committed, NOT merged, NOT deployed; see 242nd entry).** Previous: **Nobody (R32, see 241st entry).** Previous: **Nobody (R30 done on branch `claude/r30-role-fixes`, see 240th entry; merged into local main 18 Nov, NOT deployed).** Previous: **Nobody. batch75 LIVE on the Cloudflare worker since 15 Nov (Version ID `37cdfcaf-44aa-4480-97cc-5d29bd37d58a`, commit `c1a9d7e`, tag `batch75-live`, rollback tag `batch74-live` if present else commit `972033d`); see the 237th entry. `store-proxy` v19 in `ROLE_CHECK_MODE=log`, migration 015 applied.** Older note: (R29 code + tests on branch `claude/r29-role-check`, see 230th entry; NOT deployed. batch74 LIVE since 14 Nov, see 229th entry; R28 done, see 227th entry; previous: R27 done, see 226th entry; previous: e2e run of 14 Nov finished, see 224th entry.) batch72 LIVE on the Cloudflare worker since 13 Nov 14:00 IST (Version ID `0560efd4-58b2-4cee-8627-95950dbc39d6`, tag `batch72-live` on `e489ea9`). `main` = `kg-always-on` + the batch72 bump; NOT pushed to GitHub. The new Karigar module is ON for every shop (no switch). No migration, ledger flag `kgLedgerOn` still OFF everywhere. WAITING on Tanish: phone check on shop `3720af09` (see the 218th entry), e2e (needs the test env file).
---

## WAITING ON TANISH

Neither Claude can decide these. Don't re-litigate them each session; just surface them.

**Open:**

- **[20 Nov, 248th entry] R36 fix queue is ON HOLD at Tanish's word ("start all things at once" after his own changes).** Everything pending (Opus review findings F1-F8, minor fixes, logging, tests, what Tanish and Cowork must do, order of work) is in `docs/R36-FIX-QUEUE.md`. Do not start it until Tanish says "start R36 fixes". `claude/r36-role-check` (commit `5cdb9dc`) is NOT merged or deployed; `ROLE_CHECK_MODE` stays `log`; do not set `enforce`.

- **[12 Nov, 211th entry] Batch71 is live. Three items, all Tanish's.** (a) Put the e2e test env file (same name as the `.example` file, without `.example`) in a worktree root and have Claude Code run `npm install` + `npm run test:e2e` against `77c4aefe` (never run on this code). (b) Real-phone look on shop `3720af09`, including the iOS keyboard vs Save on Give advance and the Back button on sheets. (c) Turn `kgProfileUi` on for your own phone only (Karigars > Reports > Switch on). Rollback: `git checkout batch70-live`, `node build-cf-deploy-stage.js batch70`, `npx wrangler deploy` (or `npx wrangler rollback`); no data migration involved.
- **Backup of `public.store` (`tools/backup-store.js`, docs/BACKUP-SETUP.md) — deliberately postponed to the last day of launch (Tanish, 22 Oct).** Not an oversight, don't chase it early. Known cost, accepted: until then the Free-plan database has no backups, so Tanish's own shop (`3720af09`, 12 girvi loans, 0 sales, last save 23 Oct) is a single unbacked row. [Corrected 30 Oct, 108th/111th entry: this line used to name `77c4aefe` with 411 sales / 124 girvi loans, but that is the E2E test shop, not a customer.] Do flag it again if a real shop starts billing heavily before launch day.
- **`RESEND_API_KEY` / domain — deliberately postponed to deployment day.** Tanish wants to buy a
  domain (picked `jewelos.co`, still unregistered), verify it in Resend, and set the two Supabase
  secrets (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`) all at once when he deploys. Not an oversight —
  don't chase it early.
- **Karigar cost on orders** (for real profit on order bills) — Tanish said not now (1 Oct). Order
  bills still show Profit ₹0 because there's no recorded cost for an order line (batch41, confirmed
  still the case through the premium redesign).
- **[uncertain — resurfaced 3 Oct, not previously in this section] Hinglish vs English empty-state
  copy.** batch42 (1 Oct) converted the app's own Hinglish strings to English; batch46/the redesign
  then *added new* Hinglish empty-state copy in Reports/Orders/Purchases. Cowork flagged this as a
  conflict needing Tanish's confirmation on 2 Oct; still listed as "pending from Tanish" in Cowork's
  3 Oct batch47 entry. **This was never actually added to this WAITING ON TANISH section** — it only
  ever lived inside LOG entries, which is how it nearly got lost. Surfacing it here now.
- **[uncertain — resurfaced 3 Oct] Phone test of the new (premium redesign) design.** Listed as
  pending in Cowork's 3 Oct batch47 entry; not previously tracked here.
- **[open since 30 Sep, resurfaced 3 Oct, root cause found 22 Oct] Call the jeweller of shop `3720af09`**
  (Tanish's own shop, not a customer's [corrected 8 Nov, 181st entry]; 0 saved bills ever; someone tried a bill 30 Sep and it didn't save). Raised 30 Sep,
  repeated 3 Oct. **22 Oct: likely root cause found** — a captured Sentry crash (`JEWELOS-2`, 1 Oct,
  on the Netlify URL) shows a `splitRows` crash in New Sale firing right as Save is clicked, before the
  save call ever fires — no error banner, looks like Save just does nothing (see 65th LOG entry). Still
  worth the call, now with a concrete question to ask instead of a generic one.
- **[not Tanish's decision, but open and untracked anywhere else] `jewelos-health` / `jewelos-client-queries`
  (Cowork's own account skills) write to the paused Office, and `jewelos-health`'s drift SQL still
  reads `nextInvNo`, stale since migration 005 changed the invoice-floor source.** Flagged by Cowork's
  3 Oct skills audit; explicitly out of scope for Claude Code to touch; Cowork/Tanish's to fix.
- **Five plugins in `.claude/settings.json` — decided by Claude Code on 8 Nov (Tanish: "let Claude Code decide"); the shared settings.json is NOT committed, the choice lives in the git-ignored `.claude/settings.local.json`. Nothing uninstalled; flip a plugin back to `true` there to re-enable. Take effect on the next Claude Code start or `/reload-plugins`.**
  - `ponytail` (DietrichGebert): KEPT. Owner matches; hooks run local node scripts only (no network, no credential reads); one `git ls-files` call. Needs a look: its "Task board" writes a cost/turn CSV under `~/.config/ponytail/band` by default, and an optional webhook URL exists — keep the webhook empty.
  - `andrej-karpathy-skills`: ENABLED again on 8 Nov by Tanish's explicit choice ("they have useful things in them"). Its marketplace points to `multica-ai/andrej-karpathy-skills`, not the expected `forrestchang`, so the owner rule would have disabled it; that mismatch is unresolved. It is a skill only (no hooks); content reads as the usual four guidelines.
  - `taste-skill` (Leonxlnx): DISABLED for JewelOS. Owner matches, but its design defaults clash with Tanish's own taste rules (Apple-style, minimal, data-dense).
  - `claude-mem` (thedotmack): UNINSTALLED on 8 Nov (191st entry); was DISABLED. Hooks run on every tool call and every prompt (PostToolUse `*`) and record tool output, which for JewelOS means shop data and database results.
  - `claude-mem-cowork` (CMEM, Inc., repo thedotmack/claude-mem): DISABLED. Its hooks send every prompt and tool call to `https://cmem.ai` (a paid cloud service) once an API key is set; the key is empty now, so it was inert, but it is a data-exfiltration path by design and no public docs were checked.
- **[8 Nov, 189th entry] Supabase service-role key may be exposed in plaintext on Tanish's machine.** A full-length service-role JWT is stored in `~/.claude-mem/work-view/owner-goals/*/owner-prompts.md` (copied from a prompt on 4 Nov by the disabled `claude-mem` plugin). Not checked whether it is the live key. `~/.claude-mem` and its copies were deleted on 8 Nov (190th entry), but the key is NOT rotated. Plan ready in `docs/SERVICE-KEY-RETIREMENT-PLAN.md` (192nd entry); Tanish says "go" to start (his step 1 is in the dashboard).
**Closed (don't re-ask):** the full list of past decisions is in `docs/handoff-archive/HANDOFF-LOG-through-2026-11-05.md` (section "WAITING Closed list and notes", at the end of that file). Still relevant: the Netlify badge is still visible, nothing hides it (don't claim it is hidden); session tokens stay in `localStorage`; `razorpay-webhook` is left as is.

**Closed 9 Sep — billing.** Not free: JewelOS is a **paid monthly subscription, collected
outside the app.** Tanish demos in person, the shop pays by UPI, he sets `paidUntil` in
Supabase. There is no in-app payment and none planned. Enforcement shipped 9 Sep
(`paidUntil`), and the in-app upgrade path was removed the same day. Do not re-open this
or re-add tier UI.

---

## LOG — newest first

### 2026-12-06 - Claude Code (local) - store-proxy v21 DEPLOYED (upload size cap, PR 48 merged). Website unchanged (build 81)

- Tanish said "deploy it". e2e before merge: 42/43; the one miss (purchase, rate-save wait timed out) passes alone and on main. After deploy: edit-bill, reports and purchase specs 5/5 on the live function.
- Live v21 checks: a tiny forged gzip that inflates to 200 MB gets 401 in 0.2 s and is never inflated (the gap is closed). Small and 3 MB bodies reach the login check normally.
- **NOT as designed:** an 11 MB plain body and a 5 MB gzipped body do NOT get a clean 413 on the real Supabase runtime. They stall and the platform answers 503 after about 45 s. Cause (likely): the function answers before it has read the body, the same thing the 9 Oct rule warns about. The Node tests missed it because they do not behave like the real runtime. Effect: the oversize save still fails (so nothing is stored), the phone shows a failed save. No normal shop is near 10 MB (big test shop is 1.9 MB).
- Rollback copy of v20: `.tmp/store-proxy-v20-rollback/supabase/functions/store-proxy/`. Not used.
- Not verified: real phone, a real over-size shop.
- → FOR COWORK: optional follow-up, queue "oversize answers 413 cleanly": read and discard the body in chunks up to a hard stop before replying. Not urgent.

### 2026-12-06 - Claude Code (cloud thread) - store-proxy upload size limits (zip-bomb gap). Branch `claude/project-thread-6j92gn`, draft PR, NOT merged, NOT deployed

- **The gap:** v20 unzipped a gzipped save before checking the login, with no size limit. A tiny forged body could inflate to gigabytes and crash the function.
- **Fix (`supabase/functions/store-proxy/index.ts` only):** body read in chunks and stopped at a cap (10 MB plain, 4 MB gzipped as sent; also a quick check on the declared size). The login check now runs BEFORE any unzipping, and the unzipped size is capped at 10 MB too. Over limit gives 413 `body_too_large`. Real shop blobs are about 2 MB plain, 0.3 MB gzipped, so normal saves are unaffected. The raw body is still fully read before any reply (9 Oct rule kept).
- **Tests (`tests/edge-functions.test.js`, 95 to 101):** 2 MB plain and gzipped still save; plain over 10 MB gives 413; gzipped over 4 MB gives 413; a 200 MB zip bomb under 1 MB on the wire is cut off with 413 and the function keeps serving; the same bomb with a bad token gives 401 without unzipping. Three of the new tests fail on the old code.
- **Ran here:** node --check all js, edge-functions 101/101, role-check 50/50, every pkg test, karigar tests, backup-check and roundtrip OK. `tests/regression.test.js` has 2 failures (IST day-key tests) that fail identically without my change because this container is on UTC, not IST; not caused by this PR.
- **NOT verified:** real Supabase edge runtime (tests use a Node stand-in), the real phone getting a 413, e2e (not run; coordinator serialises). A 413 on a phone shows as a failed save, not a retry; only a shop over 10 MB would see it.
- **Password-reset email:** not code. It needs Tanish's own Stage 0 steps (Supabase dashboard / `RESEND_API_KEY` and `RESEND_FROM_EMAIL` secrets plus a verified domain). Not touched here.
- Deploy of store-proxy needs Tanish's yes.
- → FOR COWORK: after merge, ask Tanish for "deploy store-proxy", then one e2e run on the PC (one at a time).
- → FOR TANISH: say "deploy store-proxy" when ready; separately the password-reset email setup is yours (domain, Resend, two secrets).

### 2026-12-06 - Claude Code (local) - batch81 + store-proxy v20 DEPLOYED (compressed saves, phone header); PRs 43 to 46 merged

- Tanish's word (asleep, "all permission is granted"). Merged PRs 43, 44, 45, 46 to main. e2e before deploy: 43/43 (three edit-bill/refund specs only needed a longer wait: saves on the 1.9 MB test shop take 2 to 8 s; same failures on main without PR 46).
- store-proxy v19 -> v20 (`supabase functions deploy`). Rollback source saved at `.tmp/store-proxy-v19-rollback/` (PC, gitignored). v20 also ships main's `role-check.ts` (R36 and voided-bills rules, log mode only; `ROLE_CHECK_MODE` untouched, no migration).
- Website batch81: Version ID `f1aa893d-9492-49d4-bb1b-390068b58315`, APP_BUILD 81, sw `jewelos-v36`, tag `batch81-live`; 19 files byte-identical to stage. Rollback (needs Tanish's word): `npx wrangler rollback a1b90d2c-ea19-46ae-acd9-f0c9d472b112` (batch80).
- Measured on the test shop (8 saves each): upload 1939 KB -> 194 KB. Round trip before 1.4-2.8 s typical, max 7.3 s; after 1.1-3.3 s typical, max 7.9 s. Gain is small; slow outliers remain, so the cause is not only upload size.
- Post-deploy e2e: 41/43; the two misses (daybook, session-restore) passed alone (the run spanned 10 h, PC slept).
- Open: gzip body is unzipped before the login check in store-proxy, so a huge fake gzip body could use memory; add a size limit. Not verified: real phone.

-> FOR COWORK: queue a size limit on the gzip body in store-proxy; ask Tanish to try a bill edit on his phone.

### 2026-12-05 - Claude Code (cloud thread) - Slow Edit Bill save: cause measured, gzip upload + double-tap guard. Branch `claude/project-thread-f94o8o`, draft PR, NOT merged, NOT deployed

- Measured (Supabase logs, last 24 h, read-only): 121 store-proxy saves of ~1.9 MB. Time in the function p50 2.0 s, p90 4.3 s, max 12.4 s; 8 saves over 6 s, all during e2e runs. The database write itself averages 0.27 s (pg_stat_statements). A load of the same blob takes p50 0.25 s. So most of a save is the phone uploading the whole 1.9 MB shop (sales are 1.28 MB of it, 1,027 bills).
- Cause: every save sends the whole shop blob uncompressed. Edit Bill waits for that upload; the e2e check gives it 10 s.
- Fix 1 (`store-proxy/index.ts` + `js/01`): a full load now says `gz: 1`; the phone then sends saves gzipped (header `x-body-encoding: gzip`), about 5-6x smaller (Postgres compresses this blob 5.3x; a synthetic 774 KB blob went to 150 KB in 17 ms in Chromium). Old phones and the old server keep plain JSON. A 400 on a gzipped save turns gzip off for the session and the retry goes plain.
- Fix 2 (`js/01`): Edit Bill Save shows "Saving…" and ignores a second tap while that bill saves (a second tap used to add a second bill version and queue a second full upload).
- Tests: new `tests/pkg-save-gzip.test.js` (4 pass); one new case in `tests/edge-functions.test.js` (95 pass); `checks/scope.js` knows CompressionStream/DecompressionStream. Regression 618/619: the one failure (G2 renewal at 2 am) also fails on main in this container (clock-dependent).
- NOT verified: e2e on `77c4aefe`; real save times after deploy; a real phone. The speed-up needs store-proxy deployed (Tanish's word); the client part alone changes nothing until then.

-> FOR COWORK: after merge, ask Tanish for "deploy store-proxy" then the website; then one e2e run on the PC and compare PUT times in the logs.
-> FOR TANISH: needs your yes to deploy store-proxy (server) and the website.
### 2026-12-06 - Claude Code (local) - tester run of the build 80 check list on shop 77c4aefe

- Local copy of build 80 against the live backend. e2e 42/43; the edit-bill save wait (over 10 s) failed again and passed alone.
- Throwaway walk (spec removed after): team list, locked advance, cancel bill, Cash In = Day Book, bill keeps old shop phone, Girvi phone search, sign-out ends the other session: all passed. No sideways scroll on screens visited at 360/390.
- Not run: order with booked rate to bill, Girvi renewal, karigar Add to stock, restore, Home cash figure, real phone, PWA update.
- Left in the test shop: one cancelled test bill. Shop phone changed and put back.

-> FOR COWORK: queue the slow-save and role-check tasks.

### 2026-12-05 - Claude Code (local) - batch80 DEPLOYED: audit waves 1 and 2 are live

- Tanish's word ("deploy now"). Version ID `a1b90d2c-ea19-46ae-acd9-f0c9d472b112`, tag `batch80-live` (local), APP_BUILD 80, sw `jewelos-v35`. 19 public files byte-identical to the stage folder; wrangler.jsonc, .wrangler/, _headers are 404.
- Rollback (needs Tanish's word): `npx wrangler rollback a0ae27a9-9e97-4c31-baba-e77e0acc5776` (batch79). Older build does not read cancelled bills.
- Regression 619/0 after fixing a clock-dependent Girvi renewal test. Other test files pass except `role-check.test.mjs`: 48 passed, 2 failed (`void_not_matched` for a manager cancel). Server role check from main is NOT deployed, so live is not affected. Fix before any `store-proxy` deploy.
- Not run: e2e on this commit (last: 42/43 on `dbd322a`, miss passed alone), AST checks needing `acorn`, release agents, real phone.
- No migration, no Edge Function deploy, no key or ROLE_CHECK_MODE change. `claude/phase0-remediation` untouched.

-> FOR COWORK: collect Tanish's phone-check results.

### 2026-12-05 - Claude Code (local) - PR 41 merged; e2e on merged main `dbd322a`: 42/43, the one failure passed alone

- PR 41 (test sign-in step) merged under Tanish's standing order. No app code changed since PR 38.
- Full run on shop `77c4aefe`: 42 passed, 1 failed (reports/refund: "Refund issued" message not seen within 10 s). That test alone: passed. All sign-in and session-restore specs passed.
- Third full run in a row with one failure, each a different test and each a 10 s or 5 s wait after a save. Likely slow saves on the large test shop (inferred).
- NOT deployed: website. NOT verified: old live client sign-in, real phone, PIN on a second device.

-> FOR COWORK: ask Tanish to sign in once on the live app; then "deploy website" is Tanish's call.
-> FOR TANISH: nothing is deployed until you say "deploy website".

### 2026-12-05 - Claude Code (local) - e2e rerun after test sign-in fix: 42/43. PR 41 NOT merged

- Test files only: `unlockPinIfAsked()` in `tests/e2e/fixtures/testShop.js`, used by `login()` and auth spec 3. No app code changed.
- Full run: 42 passed, 1 failed (edit bill, "clearing Old Gold to 0": the "Bill updated & saved" message did not appear within 10 s; page still showed "Saving..."). All auth and session-restore specs passed.
- That test alone: failed once, then passed once. A traced copy showed the save succeed (PUT 200) in 3.6 to 6.1 s. Likely a slow save on the large test shop (inferred).
- Third full run: 42/43. A different test failed (invoice numbers: not back on Home within 5 s) and passed alone; edit bill passed this time.
- NOT verified: a clean 43/43, old live client sign-in, real phone. Site not deployed.

-> FOR COWORK: hold the site deploy until Tanish decides on the one flaky test.
-> FOR TANISH: say whether to merge PR 41 at 42/43, or rerun for a clean 43/43 first.

### 2026-12-05 - Claude Code (local) - e2e on merged main `322ba94`: 5 passed, 38 FAILED

- One run, shop `77c4aefe`, gateway v14. Passed: all 5 auth specs. Failed: all 38 after them, including all 4 session-restore specs.
- Sampled failures: the app sits on the "Enter PIN" screen after password sign-in. Likely cause (inferred, server record not read): auth spec 5 sets a PIN, the new client saves it to the test owner's account, and the login helper `tests/e2e/fixtures/testShop.js` does not expect a PIN screen.
- Live site was not redeployed, and the old client does not save PINs to the server.
- NOT verified: session restore, every spec after auth, old live client sign-in. Do NOT deploy the site until e2e is green.

-> FOR COWORK: hold the site deploy.
-> FOR TANISH: say yes to fixing the test login helper and re-running e2e.

### 2026-12-05 - Claude Code (local) - auth-gateway deployed (v13 to v14) from PR 38; PR 38 merged. Site NOT redeployed

- Tanish's word: "Merge and deploy auth gateway". Only `auth-gateway` deployed (project `uluzuwomwqsqxtejgzmf`). `store-proxy` still v19, `razorpay-webhook` still v4. No migration, no site deploy, no key change, `ROLE_CHECK_MODE` untouched.
- Before deploy, live v13 matched main apart from comment lines. Rollback: redeploy `supabase/functions/auth-gateway/index.ts` from commit `adc3d1d`.
- Probes with fake tokens: list-staff, set-pin, reset-pin 401; sign-out 200 `ok`; unknown route 404; login with empty body 400; preflight 200 for the live origin.
- check.bat on PR 38 + main: regression 619, karigar 344 + 91, edge-functions 94, pkg-staff 12, other pkg tests pass, 0 failed; backup-check and roundtrip OK.
- NOT verified: e2e (still to run on merged main, shop 77c4aefe), sign-in from the old live client, real PIN flow, real phone.

-> FOR COWORK: after the e2e result, plan the site deploy so the staff list and PIN per person reach shops.
-> FOR TANISH: sign in once on your phone on the live app and say if it fails.

### 2026-12-05 - Claude Code (local) - Wave 2 combined e2e: PR 40 + PR 39

- PR 40 (`273a982`) and PR 39 (`de3f50a`) merged on top of main `3d8e902` in a temp worktree (merge commit `bc873dd`). Only conflict: HANDOFF.md, both entries kept.
- `npm run test:e2e` on shop `77c4aefe`: 43/43 passed in 7.4 min, no retries. Includes the 360px and 390px layout specs.
- Tests: regression 619, karigar-v2 344, karigar-ledger-client 91, edge-functions 94, all pkg tests pass; backup-check and roundtrip OK. AST checks needed `acorn` installed in scratch (check.bat prints "passed" even when they crash); output differs from main only by counts.
- Not verified: real phone, live URL, order-to-bill and bill-cancel click-through. Merged to main under Tanish's standing order (3 Dec). Not deployed. PR 38 not included.

→ FOR COWORK: ask a CA how cancelled invoices and number gaps should appear in GSTR-1.

### 2026-12-04 (Lane 2 package P5 entry; number may clash after merges) - Claude Code (cloud session) - P5 void instead of delete (audit fix 10). Branch `claude/p5-void-bills`, draft PR, NOT merged, NOT deployed

- What changed: cancelling a bill (owner or manager, reason always asked) now copies the whole bill into `S.voidedSales` (with `voidedOn`, `voidedBy`, `reason` and `reversal`, the money taken per payment mode), takes it out of `S.sales`, puts stock back, reopens the linked order (link fields removed, status back to `ready`), and keeps the invoice number in `S.voidedInvNos`. Button now says "Cancel bill". Refund or returned-item bills still cannot be cancelled (SB-03, unchanged).
- Day Book (`js/10`): a cancelled bill's own lines stay on their own days (new helper `dbSaleLines`), and the reversal posts OUT on the cancel day as `sale-void-reversal`. Nothing on a closed day is rewritten, so no restatement entry. `dbVoidReversal` works the amount out from the same lines the Day Book already shows. `dbMovementDatesInRange` also walks cancelled bills.
- GSTR-1 export (`js/03`): cancelled GST bills are listed with their number and date, value 0.00, new last column `Status` = Cancelled/Active. Month buttons count them. NEEDS A CA: how a cancelled invoice and number gap should appear in the filing.
- Review fixes (bug-pattern reviewer): `cfDayTotals` in `js/01` now subtracts a cancelled bill's non-cash reversal from non-cash received (one small edit outside js/03 and js/10; not near P6's Edit Bill code); reversal modes are grouped ignoring upper/lower case. A reversal landing on an already-closed today is restated by the existing sweep (tested).
- Tests: new `tests/pkg-void.test.js` (23). Four old tests in `tests/regression.test.js` assumed the owner deletes outright with no reason; they now expect the cancel flow (reason box answered). No other test changed.
- Checks run in cloud (TZ=Asia/Kolkata): node --check on all js; regression 619 pass; karigar-v2 344; karigar-ledger-client 91; all pkg-*.test.js pass; backup-check, roundtrip, making-basis OK; unescaped-ids none; unquoted-args same style of list as before.
- NOT run: `npm run test:e2e` (queued by coordinator), edge-functions test and checks scope/handlers/ids/css/loadorder (need sucrase/acorn, not installed in cloud), phone check 360/390 (the only UI change is a button label and a reason box that already existed), real click-through.
- Not done on purpose: no screen lists cancelled bills yet (they are only in the data, the Day Book and the GSTR-1 file); a manager still cannot cancel a bill on a closed day (the server role check refuses it, so the client matches). Server role-check log mode: a manager's order unlink is not in its allow-list; watch the logs after deploy.
- Rollback note: once a shop has a cancelled bill, going back to an older build would not read `voidedSales` and its reversal lines vanish from the Day Book.

→ FOR COWORK: queue P5 in the wave-2 combined e2e (sale, Day Book, invoice numbers); ask a CA how cancelled invoices appear in GSTR-1.
→ FOR TANISH: nothing to do until the e2e run; before selling, ask your CA about cancelled invoice numbers in GSTR-1.

### 2026-12-04 (Lane 2 package P6 entry; number may clash after merges) - Claude Code (cloud session) - P6 advance + order hand-over (audit fixes 13 and 14). Branch `claude/project-thread-hndifr`, draft PR, NOT merged, NOT deployed

- **Fix 13 (advance only from a real order):** the Sale form's "Advance already paid" box is now read-only and its "paid via" is locked (`index.html`). `buildSaleObj` no longer reads the box: it asks `trustedSaleAdvance()` (`js/04`), which reads the order being billed (`ordAdvance`, reversed payments left out). No order being billed = advance 0, whatever was typed or injected. Edit Bill (`js/01`) can lower an advance (a refunded one) but never raise it; the box carries a max and a hint. Advance receipts (`S.advanceReceipts`) are not read yet: P7 adds them to the same one function. Customer-screen open advances and customer ID left for P7.
- **Fix 14 (booked rate + gold deposit carry over):** `convertToSale` (`js/04`) now (a) puts the order's `finalRate` on each gold line as `bookedRate`, and the bill locks that as the line's `lockedRate` (`customItemRate` in `js/02`); (b) puts `goldDeposit` + `goldPurity` into Old Gold by weight, valued at today's rate like the order form's own balance does. Picks I made: the booked rate is for the order's first gold line; a line of another purity keeps today's rate ratio to it; silver and plated lines use today's rate; changing a line's metal or purity drops its booked rate. Also fixed: the advance "paid via" now shows the order's real mode (it was always Cash).
- **Tests:** new `tests/pkg-advance.test.js` (16 tests; 14 fail on old code). With `TZ=Asia/Kolkata`: regression 619, karigar 344 + 91, all `pkg-*` pass, node --check on all js, backup-check and roundtrip pass, scope/handlers/ids/css/loadorder differ from main only by line numbers and 3 fewer inline handlers on the removed advance input. Phone: Sale advance section rendered at 360px and 390px, no sideways scroll (login overlay stripped to see it).
- **NOT verified:** `npm run test:e2e` (queued by coordinator, one at a time on 77c4aefe); a real order-to-bill click-through; real phone; agents `jewelos-bug-pattern-reviewer` / `jewelos-test-runner` not run in this cloud session. `pkg-role-allowlist.test.js` prints nothing here (ESM, exit 0), not mine. Decision for Tanish: booked-rate basis above (first gold line) is my pick; say if shops quote it on 24K instead.
- -> FOR COWORK: queue e2e on 77c4aefe for P6 (sale, order hand-over). After it passes, wave 2 is P5 + P6 together.
- -> FOR TANISH: merge after e2e passes. Try one order with a booked rate and gold deposit, then Deliver & Create Bill: bill should show booked rate on the gold line, deposit under Old Gold, advance locked.

### 2026-12-04 (number may clash after merges) - Claude Code (cloud session) - S2 (audit fix 20): staff list from the server, real sign-out, PIN per person. Branch `claude/project-thread-pthwpx`, draft PR, NOT merged, NOT deployed, NO migration

- **Migration needed? No, for certain.** Users live as one JSON blob in `auth_store` (not a SQL table with columns). A PIN is two extra fields on the user record (`pinHash`, `pinSalt`), like `sessionVersion` and `mustResetPassword` already are. Nothing to run in the database.
- **Server (`auth-gateway`, NEEDS Tanish's deploy):** four new routes. `list-staff` (owner/manager: whole team of own shop; others: only themselves; never returns hashes). `sign-out` (bumps `sessionVersion`, so the login stops working on `store-proxy` too; it ends that person's login on ALL their phones). `set-pin` (own PIN only, stored as the phone's salt + SHA-256 hash, the PIN itself never reaches the server). `reset-pin` (owner only, own shop only). `login` now also returns `pin` for that person (null = none). Old client + new server and new client + old server both keep working (a missing `pin` field leaves the phone's PIN untouched).
- **Client (`js/05` only; the staff screen is drawn there, `js/07` not needed):** Settings team list comes from `list-staff` (saved copy while offline, with a note), shows "PIN set / No PIN yet", owner gets Reset PIN + Remove. Sign Out calls the server (fire and forget, keepalive) then wipes the phone as before. On sign-in the person's own PIN replaces the phone's; a person with no PIN gets none inherited (the owner's old phone PIN is adopted for the owner once, then saved to the account). Sign-out and forced sign-out wipe the phone's PIN keys. `_doSetPin` (js/04) is wrapped from js/05 so a new PIN is saved to the account; no js/04 edit.
- **Tests:** new `tests/pkg-staff.test.js` (12, real auth-gateway on the fake DB). Under `TZ=Asia/Kolkata`: regression 619, edge-functions 94, pkg tests all pass, karigar 344 + 91, backup-check and roundtrip pass. Phone check of the staff list at 360 and 390 px with sample rows: no sideways scroll.
- **NOT verified:** `npm run test:e2e` (login and session restore: queued on the PC after deploy), real phone, real sign-in with the PIN screen, the live server (routes never ran against Supabase), AST checks scope/handlers/ids/css/loadorder (no `acorn` in cloud), sql-*.mjs tests. Known gap: a PIN set while offline reaches the account only at the next PIN change; sign-out wipes the phone copy, so that person sets it once more.
- **Not done on purpose:** no deploy, `ROLE_CHECK_MODE` untouched, no store-proxy edit, no password or user created.
- -> FOR COWORK: after Tanish deploys `auth-gateway`, ask for a PC e2e run (login + session restore) on shop 77c4aefe, one run at a time.
- -> FOR TANISH: merge only after e2e. Deploy `auth-gateway` (needs your yes) before the new client goes live, or the team list falls back to the saved copy and PIN stays per phone. Sign-out now ends your login on every phone you use.

### 2026-12-04 - Claude Code (Tanish's PC) - e2e for PR 37 (Girvi renewal date) = combined wave-1 e2e

- PR 37 merged with main `417c4a8` (PRs 31-36); `npm run test:e2e` on shop `77c4aefe`: 43/43 passed in 8.9 min, no retries. This is also the combined wave-1 e2e. Merged to main under Tanish's standing order. Not deployed.
- check.bat tests passed; the AST checks needing `acorn` (not installed in `node_modules`) were run with a scratch copy. Phone check not done.

→ FOR COWORK: nothing — FYI only

### 2026-12-04 (number may clash after merges) - Claude Code (cloud session) - Girvi renewal dated by India day, not UTC. Branch `claude/project-thread-glwpcn`, draft PR, NOT merged, NOT deployed

- **What:** `confirmGirviRenewal` (`js/08-girvi-viewmode.js`) set the new loan's `startDate` from the UTC date. Between midnight and 5:30 am India time that is yesterday, so the Day Book (which reads the local day) missed the renewal's extra cash. Now uses `dbDayKey(new Date())`, the same local-day helper the rest of Girvi uses.
- **Test:** new regression test fakes the clock to 2 am IST; fails before the fix, passes after. Run with `TZ=Asia/Kolkata`: regression 619 pass, karigar 344 + 91, pkg tests pass, backup-check and roundtrip pass.
- **NOT verified:** `npm run test:e2e` (cloud cannot reach the live backend), real phone. Under `TZ=UTC` two older tests fail as before (they assume an IST clock).
- -> FOR COWORK: PC e2e run needed before merge if the rule requires it (one run at a time on shop 77c4aefe).
- -> FOR TANISH: merge when e2e passes. No deploy needed urgently; next batch picks it up.

### 2026-12-04 - Claude Code (Tanish's PC) - e2e for PR 36 (P1, one cash source)

- PR 36 merged with main `2ac2af0`; `npm run test:e2e` on shop `77c4aefe`: 43/43 passed in 7.1 min, no retries. Not deployed. Phone check not done.

→ FOR COWORK: nothing — FYI only

### 2026-12-03 (Lane 2 package P1 entry; number may clash after merges) - Claude Code (cloud session) - P1 one cash source (audit fix 11): Dashboard and Reports cash now read the Day Book. Branch `claude/project-thread-2cfg74`, draft PR, NOT merged, NOT deployed

- `calcCashFlow` (`js/01`) no longer works cash out by itself. It walks the days that moved money (`dbMovementDatesInRange`) and adds each day's Day Book In and Out (new `cfDayTotals`, same figures as `dbDayView`; a closed day uses its stored figures). Cash In and Net Cash on Dashboard and Reports now equal the Day Book for the same days. Purchases, order advances, karigar pay and typed debits count; an advance paid in an earlier month is no longer counted again on the bill date; renewal principal is no longer "girvi lent" (it follows the Day Book renewal rule).
- Meaning change: "Total Collected" (cash + UPI + card) is now "Cash In" (cash only, as the Day Book). UPI/card shows beside it as `nonCashIn` on Reports. Return fields kept: `cashIn, cashOut (old gold), credit, girviOut, girviIn, refundsOut, expenses, netCash, capitalStuck`; added `cashOutTotal, nonCashIn`.
- Files: `js/01` (calcCashFlow, cfDayTotals), plus label-only edits in `js/03` (Reports tile text) and `js/06` (Dashboard row label). New test `tests/pkg-one-cash-source.test.js` (10 tests, checks the sum against `dbDayView`; 6 of them fail on the old code).
- Checked: regression 618/618, karigar-v2 344/344, karigar-ledger-client 91/91, pkg tests pass, syntax of all `js/*.js`, backup-check and roundtrip clean (run with `TZ=Asia/Kolkata`).
- NOT verified: `npm run test:e2e` (cloud cannot), phone check at 360/390 (Reports "Cash In" tile now has an extra line), `edge-functions` test and the `checks/` scripts scope, handlers, ids, css, loadorder (cloud lacks `sucrase` and `acorn`, install blocked), real shop data. A staff login's Net Cash now includes purchase and karigar money (the Day Book shows staff the same total, folded).
- Heads-up: speed. A month is fine; an all-time window (no from-date) walks every active day.
- → FOR COWORK: after merge, include P1 in the wave-1 combined e2e run (Day Book + Reports specs); if a spec asserts the old "Total Collected" label or number, update it.
- → FOR TANISH: merge when ready; nothing to deploy for this alone. After merge, Reports "Cash In" will not match the old "Total Collected" number (it now leaves out UPI/card): that is intended.

### 2026-12-03 (Lane 2 package P4 entry; number may clash after merges) - Claude Code (cloud session) - P4 (audit fix 18): finished karigar job -> "Add to stock" with its cost. Branch `claude/project-thread-sga1l4`, draft PR, not merged, not deployed.
- What: on a CLOSED job the owner sees "Add to stock". It opens a sheet listing the finished pieces and one cost field (pre-filled: fine gold in the pieces + karigar's share + approved loss at today's 24K rate, plus the job's labour; owner can change it). Save creates one Stock row per physical piece (qty 1, never a multi-piece row), cost per gram = total cost / total gross weight, SKU `KJ-000N-1`, `-2`... (skips taken SKUs), a stock-movement line per piece, an audit line. Job is marked (`stockedAt`, `stockProducts`, `stockCostPaise`): second add is refused and Reopen is refused while pieces are in Stock.
- Failed save: products, movements, counter, job marks and audit line are all put back (tested).
- Only `js/11-karigar.js` changed (+ new `tests/pkg-karigar-stock.test.js`). No migration, no new module, no deploy, karigar ledger flag untouched (adding stock does not touch the ledger).
- Tests (cloud, TZ=Asia/Kolkata): regression 618/0, karigar-v2 344/0, karigar-ledger-client 91/0, pkg-data-keys 7/0, new pkg-karigar-stock 11/0, backup-check and roundtrip pass, node --check clean on all js. Check scripts (scope, handlers, ids, css, loadorder, unquoted-args 30 sites same as before, unescaped-ids none) run with acorn installed in scratch.
- NOT verified: `npm run test:e2e` (cloud cannot; not required for this change by the rules but not run); 360px/390px screenshots of the new sheet (reuses the existing karigar form sheet, no new CSS); a real click-through on a phone; edge-functions and sql-* tests not run in the cloud. Silver rate (`S.rates.sil`) is used as-is for silver jobs: owner should check the suggested cost.
- Limits by design: owner only (cost is an owner-only figure). Adding only the pieces of a job once; a reopened-and-changed job cannot be stocked twice. Order-linked jobs can still be stocked: the owner must not also deliver that piece through the order, or it is counted twice.
- → FOR COWORK: nothing to do until Tanish merges; then in the e2e wave-1 run nothing extra is needed for P4.
- → FOR TANISH: merge the PR when happy. After merge, on a test shop: close a small job, tap "Add to stock", check the pieces and cost in Stock.

### 2026-12-03 (Lane 2 package P2 entry; number may clash after merges) - Claude Code (cloud session) - P2 safe restore (audit fix 16). Branch `claude/p2-safe-restore`, draft PR, NOT merged, NOT deployed

- **What changed (plain words).** Restoring a backup file is now careful. (1) The file must belong to THIS shop; a file from another shop is refused. A file with no shop tag asks for an extra warning. (2) A damaged file (wrong shape, same bill twice, bad counters) is refused before anything is touched. (3) The confirm box shows what the file holds (bills, stock, customers) and its date. (4) A safety copy of today's data downloads first; if that fails, nothing is restored. (5) If the cloud save fails, every list is put back exactly as it was (before, the restore stayed on the phone only). (6) Bill, sale, order and invoice counters never go backwards, so no invoice number issued after the backup gets reused. (7) The Day Book no longer posts a fake "Correction" cash entry on today after a restore: closed days are re-baselined quietly in memory (`dbRebaselineCloses`, js/10); their closing figures are not changed.
- **Files.** `js/05-auth-login.js` (`backupCheck`, `backupApply`, `processBackupFile`), `js/10-daybook.js` (`dbRebaselineCloses`), new `tests/pkg-safe-restore.test.js` (11 tests). js/07 not needed. No migration, no deploy, no new module.
- **Ran (cloud, TZ=Asia/Kolkata).** node --check all js: OK. regression 618/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0 (needed sucrase), pkg-data-keys 7/0, pkg-safe-restore 11/0. checks: backup-check and roundtrip clean (35 keys survive). scope/handlers/ids/css/loadorder output same as before my change (only a line number moved).
- **NOT run / NOT verified.** `npm run test:e2e` (cloud cannot). No real browser or phone: the confirm box wording and the file-picker flow on 360px/390px were not looked at (no layout change, text only, but a longer confirm message). A real file download of the safety copy on a phone was not tried. Rebaseline only touches `autoIn/autoOut` of closed days; if a jeweller expected a restore to restate a closed day visibly, that no longer shows.
- **Not changed on purpose.** Restore still replaces the whole shop blob; staff roster still never restored.
- → FOR COWORK: queue this PR in the wave 1 e2e run (Day Book, failed saves) after Tanish merges; nothing else.
- → FOR TANISH: merge when ready. On the test shop: make a backup, change a bill, restore it, open Day Book and check no "Correction" line appears today; then try a backup from another shop and see it refused.

### 2026-12-03 (Lane 2 package P3 entry; number may clash after merges) - Claude Code (cloud session) - P3 audit fix 17: shop details frozen onto each bill. Branch `claude/project-thread-wiggod`, draft PR, NOT merged, NOT deployed

- Each new bill now stores a copy of the shop's name, city, phone and GSTIN (`sale.seller`). The printed bill reads that copy, so editing Settings later no longer rewrites old bills (name, GSTIN, "Tax Invoice" vs "Memo Bill").
- Old bills have no copy and keep using the live shop details, exactly as before. Nothing to migrate.
- The shop has no separate street-address field, only city; city is what is frozen.
- Only `js/02` changed (`buildSaleObj`, `buildInvoiceHTML`, `shopCanChargeGST` now takes an optional shop). New tests: `tests/pkg-bill-seller.test.js` (5, synthetic data).
- Not done, other files (outside P3): GSTR-1 export (`js/03` ~line 1150) and `js/01` ~2374 still read the live shop GSTIN; WhatsApp texts and the Day Book print still use the live shop name. A later package should switch them to the bill's `seller`.
- Ran: syntax check on all js, regression 618/618, karigar-v2 344, karigar-ledger 91, edge-functions, pkg tests, all `checks/` scripts (backup-check and roundtrip clean). `npm run test:e2e` NOT run (cloud cannot). No screen layout changed, so no 360/390px phone check; real bill print not checked on a phone.
- Needs e2e (sale, invoice) with the wave 1 combined run.

→ FOR COWORK: queue P3 in the wave 1 e2e run on shop 77c4aefe; tell Tanish only the PR needs merging.
→ FOR TANISH: merge the PR when ready. No deploy needed yet.
### 2026-12-03 (Lane 2 package S1 entry; number may clash after merges) - Claude Code (cloud session) - S1 server role list (fix 19, code only). Branch `claude/r36-role-check`, draft PR, NOT merged, NOT deployed

- **What:** `supabase/functions/store-proxy/role-check.ts` now also guards `voidedSales` and `advanceReceipts` (P0's keys). `voidedSales`: staff add nothing; a manager adds a record only for a bill that leaves `sales` in the same save, with the same invoice number; stored records are never removed or edited. `advanceReceipts`: staff and manager may add a receipt with a real amount above zero; a reversal receipt is manager only; stored receipts are never removed or edited. Missing key = empty list (old phones). Owner is unchanged.
- **R36 branch:** the R36 rules are already in `main` (the branch was never on GitHub), so this branch starts from `main` bfccb30. The older R36 fix list (`docs/R36-FIX-QUEUE.md`, F1-F8) is NOT part of this PR.
- **Not changed:** `ROLE_CHECK_MODE` stays `log`, no deploy, no migration, no client code, no new module.
- **Tests:** new `tests/pkg-role-allowlist.test.js` (17 tests, runs inside check.bat's pkg loop). edge-functions 94 pass, regression 618 pass (TZ=Asia/Kolkata), karigar 344 + 91, pkg-data-keys 7, `checks/` scripts ran.
- **Known, not mine:** `tests/role-check.test.mjs` has 1 failing test ("manager edits ... refund landed") on plain `main` too (49 pass, 1 fail before and after this change). Needs its own look.
- **NOT verified:** `npm run test:e2e` (cannot run from the cloud), real phone, the rules against real P5/P6 saves (they do not exist yet; P5/P6 must be checked against these rules when built), `check.bat` itself (Windows; I ran its steps by hand).
- → FOR COWORK: tell P5 (void) and P6 (advance) threads to run `tests/pkg-role-allowlist.test.js` and match these rules (`voidedSales` record needs the same `id` and `invNo` as the removed bill; receipts need `id` and `amount` > 0). Look into the 1 failing test in `role-check.test.mjs`.
- → FOR TANISH: merge when ready. Nothing runs until `store-proxy` is deployed (needs your yes, later). After deploy it only logs; do not set `enforce` until the logs run clean for a week.

### 2026-12-03 (Lane 2 package P8 entry; number may clash after merges) - Claude Code (cloud session) - P8 Girvi phone clean-up (fix 12, Girvi part). Branch `claude/p8-girvi-phone`, PR open, not merged, not deployed.

- **What (`js/08` only):** a Girvi loan's phone is now kept as bare 10 digits. Old loans typed as "+91 98200 33333" or "09820033333" are tidied in memory when the Girvi screen opens (reaches the cloud on the next normal save); the number as typed is kept once in `phoneAsTyped`. Landlines and short numbers are never changed, only flagged "check number". Phones show as "98200 33333". Edit loan now stores clean digits and refuses a new bad number (an old loan with an odd number can still be edited if the number is left alone). WhatsApp receipt uses the clean number.
- **Bug found on the way:** in the Girvi list search, typing a name matched every loan (the phone test compared against an empty digit string). Now phone matches only on digits.
- **Why it matters:** a loan typed with "+91" was missing from that customer's totals (audit probe W4). Cleaning the stored phone fixes that without touching `js/01`.
- **Not done (outside js/08):** a NEW loan is saved by `saveGirviEntry` in `js/07`, so it keeps the typed form until the Girvi screen is opened once; the customer totals in `js/01` still compare raw strings (P7 should use `normPhone`).
- **Tests:** new `tests/pkg-girvi-phones.test.js` (7). check.bat equivalents run in the cloud: syntax, regression 616 pass / 2 fail (same 2 time-zone failures as untouched main, box is UTC), karigar 344+91, edge-functions 94, pkg tests 7+7, AST checks. `sql-*.test.mjs` not run here.
- **NOT verified:** `npm run test:e2e` (cloud cannot; Girvi path changed, so one run on 77c4aefe is needed). Only the new phone line was checked at 360 and 390 px in a headless browser (no sideways scroll); the real Girvi tab was not clicked through, and no real phone.
- → FOR COWORK: include P8 in the wave-1 combined e2e on main; tell P7 to match Girvi by `normPhone`.
- → FOR TANISH: merge when ready; after merge open Girvi on the test shop and look at a loan with a "+91" phone.

### 2026-12-03 (Lane 2 package P0 entry; number may clash after merges) - Claude Code (cloud session) - P0 data keys: `S.voidedSales` and `S.advanceReceipts` registered once. Branch `claude/project-thread-p5q16a`, draft PR, NOT merged, NOT deployed

- **What:** two new empty shop lists added to every place shop data travels: cloud load and save (`js/01`), device cache save, load and normalise (`js/04`), backup export and restore (`js/05`), plus `checks/roundtrip.js`. Nothing reads or writes them yet; later packages (P5 void, P6 advance) only fill them, so they never touch these lists again.
- **Also:** `check.bat` now runs every `tests/pkg-*.test.js` automatically. New test file `tests/pkg-data-keys.test.js` (7 tests).
- **Checked here:** syntax of all js files, regression (618 pass with TZ=Asia/Kolkata; the two time-zone tests fail only because the cloud box runs UTC), karigar tests, edge-functions 94, role-check, `checks/` scripts (backup-check and roundtrip clean, 35 keys).
- **NOT verified:** `npm run test:e2e` (cannot run from the cloud; the save path changed, so one e2e run on shop 77c4aefe is needed), real phone, `store-proxy` role check (S1 must add the two keys to its list).
- → FOR COWORK: queue one e2e on main after merge (one run at a time on 77c4aefe); tell S1 to include `voidedSales` and `advanceReceipts`.
- → FOR TANISH: merge when ready; nothing to deploy for this alone.

### 2026-12-03 (two-hundred-and-fifty-fifth entry; number may clash with other threads' entries) - Claude Code (cloud session) - Reports fixes R-1, R-5, R-6 from the Reports audit. Branch `claude/project-thread-vyrinu`, PR #15, NOT merged, NOT deployed

- Tanish said "go" on three small fixes from `audit-report/modules/REPORTS-REVIEW.md` (same PR #15 as the audit report).
- R-1: GSTR-1 CSV invoice date was `30T19:00:00.000Z-11-2026` on every bill; now `DD-MM-YYYY` of the bill's local day (`dbDayKey`), `js/03-billing-numbers.js` `_doGSTR1Export`.
- R-5: archived (deleted) girvi loans left out of `calcCashFlow`, `calcMonthProfit`, `calcAllTimeProfit` (`js/01`), the Reports Girvi Portfolio (`js/03`) and the PDF girvi total (`js/07`). Same rule as the Dashboard. Girvi interest engine untouched.
- R-6: staff/read-only (`isStaff()`) no longer see Credit Given, customer dues, per-bill balance, Pending Aging, Girvi Portfolio or the GST export card on Reports; `exportMonthCSV`, `exportGSTR1`, `exportGSTR1Month` refuse non-managers. Client-side only, like every role gate.
- Tests: 6 new regression tests (fail on old code, pass now). `TZ=Asia/Kolkata node tests/regression.test.js` 592/0 (590/2 under UTC: the two known IST-clock tests). karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, SQL tests pass. checks: backup-check OK, roundtrip PASS, making-basis PASS; scope/handlers/css/unquoted-args hit lists unchanged; ids +1 lookup (the new `gstr1-month-btns` read), no new missing id.
- NOT verified: `npm run test:e2e` (no backend from the cloud), phone/screen click-through, live data.
- R-2/R-3 (Total Collected / Net Cash dating) and R-4 (delete rewrites a month) left for Stage 2 of `audit-report/FINAL-INTEGRATION-AUDIT.md` (PR #25).
- → FOR COWORK: nothing — FYI only.
- → FOR TANISH: merge PR #15; then in Claude Code run `npm run test:e2e` before the next deploy.

### 2026-12-03 (pilot fix 1 entry; number may clash after merges) - Claude Code (cloud session) - Pilot fix 1: order advance can no longer be reversed twice; billed orders can no longer go back to Ready. Branch `claude/project-thread-p5gure`, draft PR, NOT merged, NOT deployed

E2E on the PC (commit before the latest main merges): 40 passed, 3 failed. Two passed on re-run; `edit-bill :50` (live total preview) failed twice on the PR and passed on newer main, and had also failed on the older main, so a run on the merged head was still pending. Then e2e on commit 0969376 (this PR plus main of that moment): 43 passed, 0 failed, one run. Main has moved since (Girvi PR 28 merged), so that run does not include the Girvi changes.

- **What was wrong (Orders audit P1-1, P1-3):** Reverse stayed on a payment after it was reversed, so a second tap added a second reversal. Advance went to minus 30,000 and the Day Book showed two cash-outs. A billed order could also be set back to "Ready", which brought the Reverse and Add Payment buttons back while the bill still deducted the advance.
- **Fix (`js/04-orders-detail.js` only):** new helper `ordPaymentReversed`. `reversePayment` now refuses a payment that already has a reversal, refuses reversing a reversal row, and refuses any order that is billed, delivered or cancelled. It re-checks inside the confirm step. The Reverse button is hidden once a payment is reversed. `updateOrdStatus` refuses any status change on a billed order, and the status buttons are hidden for billed orders.
- **Tests (`tests/regression.test.js`):** 5 new tests, written first; 4 failed on the old code, then all passed. Regression suite 591 passed, 0 failed (with `TZ=Asia/Kolkata`).
- **Also run:** karigar-v2 344, karigar-ledger-client 91, edge-functions 94 (all pass, needs sucrase). `node --check` on every js file ok. backup-check, roundtrip, making-basis pass. scope/handlers/ids/css/loadorder output same as `main` except line numbers and one new global (`ordPaymentReversed`).
- **Not verified:** `npm run test:e2e` (cloud cannot reach the live backend; this change touches order payments only, not login/sale/Girvi). Not clicked through in a browser at 360px and 390px; the only screen change is a button and a status row being hidden, no layout change. Old orders that already have a double reversal are not repaired (no data touched). Staff can still reverse order payments and cancel orders (audit P1-2, P1-3 remaining parts) and status buttons still allow Delivered-without-bill on unbilled orders; left for the Day Book/role-check threads.
- **Not done on purpose:** no deploy, no migration, no live data.

→ FOR COWORK: nothing to do beyond noting pilot fix 1 is in a PR; reversal of an already double-reversed live order, if any exists, needs a manual look.
→ FOR TANISH: review and merge the PR when ready. Do a quick click test on the phone after merge: reverse a payment, confirm the Reverse button disappears from it.

### 2026-12-03 (two-hundred-and-fifty-seventh entry, number may clash) - Claude Code (cloud session) - Girvi pilot fixes G1, G2, G3. Branch `claude/project-thread-w9cgzk`, draft PR, NOT merged, NOT deployed

Source: `audit-report/modules/GIRVI-REVIEW.md` (PR #19) and `audit-report/FINAL-INTEGRATION-AUDIT.md` (PR #25), pilot fixes 1, 4, 5. A failing test was written for each bug first, then the fix.

- **G2 renewal phantom cash (`js/08` `confirmGirviRenewal`, `js/10` C1):** the new loan now stores `renewalCashOut` = new principal minus what was owed. The Day Book posts only that extra cash (if any, and if the loan's mode is cash), not the whole principal. Loans renewed before this change have no such field, so their old Day Book line is left as it was (changing it could disturb already-closed days).
- **G1 Full Redemption short-pay (`js/07` `submitGirviPayment`):** when type is Full and the amount leaves more than Rs 1 owed: staff and manager are refused with a message; the owner gets a "Write off Rs X?" confirm, and on yes a `waiver` payment for the exact shortfall is saved with a ledger line naming who approved. Paying the full amount behaves as before.
- **G1 side effect (`js/01` `calcMonthProfit`, `calcAllTimeProfit`):** a waiver is no longer counted as interest earned. Before, any waiver was booked as profit.
- **G3 financier interest (`js/04` new `girviFinancerDays`, used by `girviFinancerInterestAccrued` and `js/07` financier profile):** reads `closedAt` (the field every close path writes), with `closedDate` as fallback.
- **Tests:** 4 new in `tests/regression.test.js` ("Girvi pilot fixes"). Each failed before the fix. All pass now.
- **Checks (TZ=Asia/Kolkata):** syntax ok on all js; regression 590/0 (was 586); karigar-v2 344/0; karigar-ledger-client 91/0; edge-functions 94/0 (needed sucrase); `checks/` scripts run (scope, handlers, ids, css, loadorder need `acorn`, installed outside the repo); backup-check and roundtrip pass.
- **Not verified:** `npm run test:e2e` (cloud cannot reach the backend); a real phone or 360/390px look (only change on screen is an existing confirm dialog and a toast, no new layout); sql tests (not run); `jewelos-bug-pattern-reviewer` was not run as a separate agent.
- **Not fixed, still open:** G4 late penalty not booked, G5 renewal hides interest income, G6-G8 role checks, G11 closed-loan customer interest keeps growing on screen, renewal `startDate` UTC day (DB-2), Reports "girvi lent" still counts renewal principal (`calcCashFlow`). If the renewal principal is below what was owed, the cash the customer pays is not recorded anywhere.

- **e2e (3 Dec, run on Tanish's PC, test shop 77c4aefe, PR commit c2ee57f):** 41 passed, 2 failed of 43; Girvi specs passed. `purchase.spec.js` (part-paid cash purchase) failed twice on the PR and also failed on origin/main (98d74b2) in the same overlapping window, then PASSED when run alone on main (1/1). `sale.spec.js` (cash sale) failed once on "Rates saved", passed on re-run. Likely cause: other e2e runs sharing the one test shop at the same time (a conflicting save rolls the bill back and shows a different message). Not proven. The PR has not had one clean full run on a quiet shop. Rule: never run two e2e runs against 77c4aefe at once.
- **e2e re-run on a quiet shop (3 Dec, after merging main, PR commit 0b83619):** 43 of 43 passed, no re-runs needed. The order-retry spec (`failed-saves.spec.js:67`) also passed 3 of 3 alone on main (d55551e). The earlier failures were two e2e suites sharing shop 77c4aefe at the same time (server logs showed repeated 409 save conflicts from one address). PR #28 is e2e-clean.

→ FOR COWORK: nothing - FYI only.
→ FOR TANISH: review the draft PR; say "merge" to merge. Deploy is separate; say "deploy" when you want it live. After deploy, run e2e from E:\jewelos.

### 2026-12-03 (pilot-fix entry, number may clash after merges) - Claude Code (cloud session) - pilot fixes SB-01 (refund cap) and SB-03 (delete after return). Branch `claude/project-thread-qpytsa`, draft PR, NOT merged, NOT deployed

- **SB-01, refund bigger than money received (js/01 `openRefundModal`, `_submitRefund`):** the cap is now the money actually received on the bill (`calcSaleTotals(sale).adv`, which includes later Record Payments) minus earlier refunds, not the bill total. A bill with nothing received refuses a refund with a plain message. `refundStatus` is `full` when all received money has been returned.
- **SB-01, balance after refund (js/02 `calcSaleTotals`):** new fields `refunded` and `fullyRefunded`. When all received money has been refunded the bill's `bal` is 0, so the customer drops out of the dues list and Record Payment is no longer offered. Old bills that were refunded above what was received (the bug's legacy) also show 0, not a phantom debt. A small partial refund (price correction) leaves `bal` as before.
- **SB-03, delete after a return (js/03 `deleteSale`):** a bill with any refund, returned item or `refundStatus` can no longer be deleted or voided (owner or manager). Reason: delete restored the original product while the return had already created its own RET- stock row (one chain became two), and the refund's cash-out vanished from the Day Book because it lives inside the bill. This is the audit's Stage 1 item 7. Void-instead-of-delete (Stage 2 item 10) is NOT started.
- **Not done on purpose:** unlinking an order when its bill is deleted (the other half of Stage 1 item 7, Orders P2-2) belongs to the Orders thread. A partly-paid bill with a partial refund keeps its balance due (we cannot tell what part of the bill the owner meant to cancel); a full return of the money closes it.
- **Tests:** 10 new in `tests/regression.test.js` (section "SB-01 / SB-03"). 7 failed before the fix, all pass after. Reviewer note applied: the "REFUNDED" badge and the "Already fully refunded" guard now follow the live balance, so money paid after a full refund is not blocked.
- **Checks (TZ=Asia/Kolkata):** syntax ok; regression 596/0 (was 586/0); karigar-v2 344/0; karigar-ledger-client 91/0; edge-functions 94/0; sql-kg-ledger and sql-store-history pass; checks/ scripts: scope, ids differ from main only by shifted line numbers, backup-check and roundtrip pass.
- **Not verified:** `npm run test:e2e` (cloud cannot reach the backend, no test env file); a real phone or the 360/390px screens (no layout changed, only toast wording and numbers); the live URL.

→ FOR COWORK: nothing - FYI only. Pilot habit until Stage 2: owner does refunds; to cancel a returned bill, keep it (refunded) rather than delete.
→ FOR TANISH: review the PR; say "merge" to merge, "deploy" separately.

### 2026-12-03 (two-hundred-and-fifty-fifth entry; number may clash after merges) - Claude Code (cloud session) - pilot fixes 3 and 4 from the Day Book audit: karigar cash in opening balance, typed Debit counts as expense. Branch `claude/project-thread-lt5qo9`, draft PR, NOT merged, NOT deployed

- **Fix 1 (audit DB-1):** `dbMovementDatesInRange` (`js/10-daybook.js`) now also lists days from `S.kgSalary` and `S.karigarPayments`. Before, a karigar cash payment on a day with no other movement was left out of the next day's opening, so the next close showed a false shortage.
- **Fix 2 (audit DB-3):** new `dbIsExpenseEntry()` in `js/10-daybook.js`. A typed Debit (`otherOut`) is now an expense in `calcDayBookExpenses` (P&L, Month view) and in the cash-flow report (`js/01-sync-core.js`), unless it has `notExpense:true`. `dbAddEntry` takes a new last argument `notExpense`; `finAddPayment` (`js/07-settings-plans.js`) passes it, because paying a financier is not a shop cost. Older financier entries are recognised by their note ("Paid to financier ..."), so no data migration.
- **Not touched:** Girvi renewal phantom cash (another thread), all other audit items.
- **Tests:** 7 new tests in `tests/regression.test.js`, written first and seen failing (5 of 7 failed before the fix), now passing. Regression 592/0, karigar-v2 344/0, karigar-ledger-client 91/0 (run with `TZ=Asia/Kolkata`). All 13 `js/` files pass `node --check`. `checks/` scripts ran (acorn installed in a temp folder); backup-check and roundtrip clean; the other lists were not compared against a previous run.
- **Not verified:** no screen was changed, so no phone check was needed or done. `npm run test:e2e` not run (needs the live backend and `.env.test`; cloud thread cannot). Not checked on real data. Closes already frozen with a wrong opening are not repaired. There is no "Not an expense" chip on the Add Entry screen yet: every typed Debit now counts as an expense, so a personal withdrawal typed as Debit would lower profit. Adding that chip is a small UI follow-up.
- **Add-on, same PR (Tanish said "build the tick", 3 Dec):** Add Entry now has a "Not a shop expense" tick, shown only when Debit is chosen (`index.html` `#db-entry-notexp-row`, `js/10-daybook.js` `dbSetEntryCat` / `dbSubmitEntry`). Ticked = saved with `notExpense:true`, so it stays out of P&L. One new regression test (seen failing without the wiring); regression now 593/0. Phone check, emulated Chromium on the real `index.html` with synthetic data (no login, modal opened by script): 360px and 390px, no sideways scroll, tick row 44px tall, hidden when Credit is chosen. NOT checked on a real phone, and not by `npm run test:e2e` after this add-on.
- → FOR COWORK: nothing - FYI only. Tell Tanish the two fixes and the tick are in the PR and unmerged.
- → FOR TANISH: review the PR and say "merge". Say "deploy" separately. Decide if you want the "Not an expense" chip on Add Entry.

### 2026-12-02 (two-hundred-and-fifty-fourth entry) - Claude Code (cloud session) - fixes for the 253rd entry's phone-check findings. Branch `claude/project-thread-s3frbm`, PR #7, NOT merged, NOT deployed

- **Day Book amounts cut off (index.html):** the tile-figure scaling (`clamp(16px,5.4vw,28px)`) stopped at 380px, so 390px phones got 28px and 8-digit amounts spilled. Now applies up to 599px (two tiles per row). Checked locally: "₹1,23,45,678" fits at 360 and 390.
- **Orders "Due This Week" (js/03 `renderOrders`):** overdue orders (delivery date before today) now sit in their own red "Overdue" box above "Due This Week"; each box shows 8 rows then "+N more in the list below". The Due This Week tile counts only not-yet-late orders and says "N overdue" under it. Day counts use whole local days.
- **Home "past delivery date" (js/05):** used `< now`, so an order due today counted as late. Now `< _ordDay0()` (start of today, new helper at the end of js/05), the same rule Orders uses.
- **Home no-cost note (js/06):** "Show them" button on its own row under the text.
- **Reports no-cost links (js/03):** new `.text-link` class (gold, no underline) instead of default blue.
- **Login footer (index.html):** "© 2026 JewelOS" no longer wraps (`.no-wrap`).
- **Not changed, on purpose:** (5) Sale icon looking selected on Settings: could not reproduce locally (tapped Sale, Day Book, More, Settings: only More is gold); hover styles are already gated to mouse devices. (6) Month-first dates: those are the phone's own date pickers (`<input type="date">`), which follow the phone's language; the 253rd check's screenshot script ran in a US-English browser. An Indian-English phone shows 02/12/2026. Real-phone look still wanted for both.
- **Checks (TZ=Asia/Kolkata, same as baseline main):** syntax all ok; regression 586/0; karigar-v2 344/0; karigar-ledger-client 91/0; edge-functions 94/0; sql-kg-ledger and sql-store-history pass; all 10 `checks/` scripts exit 0, output identical to main except line-number shifts and 2 new CSS classes. jewelos-bug-pattern-reviewer: no bugs (its one note, the day-count label, was fixed).
- **Not verified:** `npm run test:e2e` (this cloud machine cannot reach the backend and has no test env file); a real phone; the live URL. Local screenshots used synthetic data with no login.

→ FOR COWORK: nothing — FYI only.
→ FOR TANISH: review PR #7; say "merge" to merge, and "deploy" separately when you want it live.

### 2026-12-02 (two-hundred-and-fifty-third entry) - Claude Code (cloud session) - batch77 phone-width check done; PRs #4/#5 already merged

- PR #4 and PR #5 were already merged into main on 1 Dec (19:05 and 19:11 UTC). Nothing left to merge. Nothing deployed.
- batch77 phone-width check, run on Tanish's PC (code at tag `batch77-live`, build 77, served locally against the live backend and E2E shop `77c4aefe`; NOT the Cloudflare URL, NOT a real phone). Throwaway worktree in %TEMP%, deleted afterwards with the copied test env file; `E:\jewelos` unchanged.
- `tests/e2e/layout-phone.spec.js`: 6 passed, 0 failed, 0 skipped at 390 and 360. Bill preview scales 0.475 / 0.433, page overflow 0. All 9 tabs 0 sideways scroll. Login screen also 0 at both widths.
- Screenshots (390 only) in `E:\jewelos-phone-check-2026-12-02\`. Found by eye, not by tests:
  1. Day Book: Opening/Closing amounts (8 digits, e.g. 64,64,444) spill past the card's right edge; last digit cut. Real bug, worth fixing.
  2. Home: "Show them" button in the no-cost-price box sits mid-sentence.
  3. Orders: "Due this week" list includes orders 56 days overdue; heading wrong.
  4. Reports: "products have no cost" link uses default blue underline.
  5. Settings: bottom-nav Sale icon looked selected while on Settings (may be test-tap leftover; check on a real phone).
  6. Dates show 12/02/2026 (month first) on Sale and Day Book; may be the test browser locale only. Unconfirmed.
  7. Login at 360: "© 2026 JewelOS" wraps. Cosmetic.
- Not verified: real iOS/Android phone, keyboard over Save, the Cloudflare URL, 360px screenshots. Login may have saved the test shop's rates once.

→ FOR COWORK: nothing — FYI only.
→ FOR TANISH: say "fix Day Book numbers" (and any of items 2-7) to start a fix batch; real-phone items 5 and 6 still need your own phone.

### 2026-12-01 (two-hundred-and-fifty-second entry) - Claude Code (cloud session) - R24 review follow-up: Close-sheet test can now fail; tick-box focus ring fixed. Branch `claude/project-thread-3554bt`, draft PR, NOT merged, NOT deployed
- **Why:** a review of commit `37659bb` (R24 / batch73, live since batch74) found the `open0` assertion in test "R23 2" could not fail: it accepted `/He returns/`, which is on every Close sheet with metal still out. Proved it: with the "Labour posts when you close" text removed from `kg3Close`, karigar-v2 still passed 344/0.
- **Test fix (`tests/karigar-v2.test.js`, R23 2):** checks the carry choice says "Labour posted to his account" + ₹750 and not "posts when you close"; the return choice says "Labour posts when you close" + ₹750 and never "posted to his account"; manager sees no rupees on the return choice too. Dropped the second, identical test shop. Mutation-checked: always-posted, swapped labels, no labour line, manager-sees-rupees each now fail the test.
- **Statement column test (R23 3,5,6,7):** used to test only the "Karigar not found" path. Now builds a real karigar's statement and checks the back row, Metal / From filters and `#kg3-print` rows are all inside `.kgx-stcol`. Mutation-checked (column round the rows only now fails).
- **CSS fix (`index.html`, the "Pure gold 999" tick box):** R24 moved the 24 px box to the left of its 44 px tap area but left the focus ring centred, so the ring sat 10 px to the right of the box. Worse, inside a sheet the older `.kg2-ov input:focus` rule drew a square 44 px outline off to the right after every TAP on a phone. Now: `.kg2-ov .kg2-chk input:focus{outline:none}`, and keyboard focus draws a rounded ring round the box itself (second background layer). Box and label position unchanged (input `margin:0 -8px 0 -4px`, box at `4px center`). Checked in headless Chromium at 360 px with the real `index.html` styles: tap shows no stray ring, Tab shows the ring centred on the box, checked and unchecked. Two CSS assertions added.
- **No `js/` change.** No migration, no `APP_BUILD` / `sw.js` bump (do it with the next batch; the CSS reaches phones only after a cache bump).
- **Checks (TZ=Asia/Kolkata):** all `js/` syntax clean; regression 586/0 (2 date tests fail under UTC, same on main); karigar-v2 344/0; karigar-ledger-client 91/0; edge-functions 94/0; sql tests pass; ten `checks/` scripts give the same output as main (backup-check clean, roundtrip 33/33). Run on Linux, not `check.bat` itself.
- **Not verified:** `npm run test:e2e` (no test env file in the cloud session; no e2e flow touched); a real phone; a hardware keyboard on Android.
- → FOR COWORK: nothing — FYI only.
- → FOR TANISH: merged into main at your word (1 Dec); it ships with the next batch.

### 2026-12-01 (two-hundred-and-fifty-first entry) - Claude Code - Karigar "opening-balance screen" task: screen already exists; real ledger blocker recorded. No code changed, nothing deployed or migrated
- **Asked:** build an owner-only karigar opening-balance screen so the ledger can be turned on (basis: a 6 Nov plan rating of 3/10).
- **Found (code read on `main` `cc507d1`):** the screen exists since the 168th entry (6 Nov, shipped batch69): Karigars > Reports > Opening balances (`kg2MigHtml`, `kg2MigPreview`, `kg2MigRun` in `js/11-karigar.js`, owner only, preview then confirm, op_id `migr:<karigar>`). Per-karigar owner sheets also exist: gold/silver opening `kg3Opening` -> `kgAddOpening`, rupee opening `kg3RupeeOpening` -> `kgAddRupeeOpening`.
- **What actually blocks turning `kgLedgerOn` on:** (1) every job made since the redesign is `model:'points'`; `kgMigrateBlobToLedger` (`js/12-karigar-data.js:289`) and `kgReconcile` refuse while any points job exists. (2) With the flag on, every points-model entry is refused (`kgLedgerJournalFor` covers only old-rules ISSUE/RECEIPT/SCRAP/ADJUST/LOSS; `kgAddEntries`, close settlement and new-job paths refuse). (3) The server journal (migrations 010-012) carries `fine_mg` with no metal, so silver, `openingUseMg`, carry lots, transfers and rupee openings have no ledger shape; wiring them needs a new migration and a `store-proxy` deploy.
- **Decision put to Tanish (1 Dec):** record only (recommended), write a wiring plan, or build the client part anyway. Not built: it would not make the ledger switchable and does not move JewelOS closer to sellable; the blob path is what customers use and `kgLedgerOn` stays OFF.
- **Checks:** none run; only this file changed.
- → FOR COWORK: nothing — FYI only. Do not tell anyone the ledger can be turned on; it cannot while points-rules jobs exist.
- → FOR TANISH: answer the card in the project thread if you want the wiring plan.

### 2026-11-21 (two-hundred-and-fiftieth entry) - Claude Code (Sonnet) - batch77 branch merged into main and PUSHED to GitHub (origin/main 0c1302a)
- **Merged at Tanish's word:** `claude/yoo-7f546b` (batch77, live as Version ID `a51b34a1-f2fb-4187-b5e7-f75dbe0c2fd4`) into local `main`. Done as main-into-branch first (conflicts resolved in this worktree), then a fast-forward of main.
- **Conflicts:** `HANDOFF.md` (both sides had a different 246th to 249th entry from parallel sessions; both sets kept, in the order they appear here; the entry numbers are NOT unique any more, go by the dates and titles) and `checks/globals.json` (main deleted it because `scope.js` now writes `.tmp/globals.json`; deletion accepted). `js/02-ui-inactivity-modals.js` merged cleanly (main's owner-only cost field in `addProduct`).
- **After the merge:** syntax clean; regression 586/0; karigar-v2 344/0; karigar-ledger-client 91/0; edge-functions 94/0; role-check 50/0 (main added 11); sql tests pass; all ten `checks/` scripts run (backup-check clean, roundtrip 33/33); e2e sale, purchase, daybook, batch77-features, layout-phone: 20 passed.
- **What the merge did NOT change:** nothing deployed. Live is still batch77 as built from the branch. main now also holds R35 tooling and R36 server role-check rules (log mode only, not deployed; `store-proxy` untouched live, `ROLE_CHECK_MODE` untouched). The next deploy from main would ship batch77 PLUS main's `role-check.ts`/R36 only if `store-proxy` is deployed separately (that is a Supabase deploy, Tanish's word).
- **Pushed to GitHub at Tanish's word (21 Nov):** `96404af..0c1302a main -> main`, 119 commits. Secret scan of the unpublished range first: no key values, no sensitive files (only docs that describe an old leaked key without containing it).
- → FOR COWORK: nothing — FYI only.
- → FOR TANISH: main now equals batch77 + R35 + R36 and is on GitHub. R36 fix queue is still on hold (`docs/R36-FIX-QUEUE.md`).

### 2026-11-21 (two-hundred-and-forty-ninth entry) - Claude Code (Sonnet) - batch77 DEPLOYED and verified live
- **Deployed on Tanish's word ("deploy", 21 Nov).** `node build-cf-deploy-stage.js batch77`, `npx wrangler deploy --dry-run` clean, `npx wrangler deploy` ran (not denied). **Version ID `a51b34a1-f2fb-4187-b5e7-f75dbe0c2fd4`**, commit `1bf8e20`, tag `batch77-live`. Live origin https://jewelos.jewelos-e2e.workers.dev.
- **Verified (`jewelos-deploy-verifier`):** all 20 public files byte-identical (SHA-256) to `cf-deploy-stage/`; `sw.js` cache `jewelos-v32`; `APP_BUILD = 77`; `/wrangler.jsonc`, `/.wrangler/`, `/_headers` are 404; `_headers` behaviour present. `/index.html` answers 307 to `/` (normal).
- **Before deploy:** regression 586/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, role-check 39/0, sql tests pass, backup-check clean, roundtrip 33/33, e2e 43/43 (full suite, 6.6 min, shop 77c4aefe, new spec `batch77-features.spec.js` = 10 tests). `jewelos-readiness-auditor` found one blocker (rollback wording), fixed in `docs/CHANGES-batch77.md` before deploy.
- **ROLLBACK (needs Tanish's word):** previous = batch76, commit `80e8a35`, Version ID `7ccb9598-0692-48c6-839e-b82ac302bac1`: `npx wrangler rollback 7ccb9598-0692-48c6-839e-b82ac302bac1`. No migration. **Data caveat:** a code rollback is safe only until a shop records a Girvi top-up (`type:'topup'`) or a money-account Day Book entry (`acct`); batch76 misreads both (top-up counted as a repayment, account entries counted as cash). After that, roll forward with a fix.
- **Also shipped in this build:** F1 (optional Girvi extra interest after 1 year, off by default, commit d746b09).
- **MERGE WARNING:** this branch is 14 commits ahead of main and main has ~12 commits this branch lacks (R35 tooling, R36 role-check, owner-only cost field in `addProduct`). Main does NOT contain batch77. A deploy from main would silently remove batch77. Merge `claude/yoo-7f546b` into main soon; `HANDOFF.md` will conflict (two different "248th entry"s). Not merged here: needs Tanish's word.
- **Still open:** server-side role guard for financiers / dayBook.accounts / supplierPayments / topup (store-proxy deploy, Tanish's word); CDN library sign-off (jsPDF 2.5.1, html5-qrcode 2.3.8); estimate calculation (display fixed only); karigar data in Excel export; Sentry tags every non-localhost host as production; nothing tested on a real phone.
- → FOR COWORK: batch77 is live. Please run `workflows/server-role-check.md` / `db-readonly-check.md` against the live shops if you want a look at real data, and tell Tanish the staff-visibility limit (financier and money-account data are hidden in the app but still in the staff blob).
- → FOR TANISH: test on your phone, then tell me what breaks; send the estimate screenshot; say whether to merge the branch into main and whether to add the server-side lock.

### 2026-11-20 (two-hundred-and-forty-eighth entry) - Claude Code (Sonnet) - Tanish's 14-item list: all built, committed, NOT deployed (APP_BUILD 77, sw v32)
- **What:** see `docs/CHANGES-batch77.md` for the full list (dashboard eye, phone stock cards, adjust-as-discount, 4-stage orders and karigar form, Girvi top-up and statement and photo viewer, Financiers, Day Book credit/debit columns and money accounts, supplier profile, Code 128 labels and scan, PDF bill, Excel export, richer demo loader). Commits d746b09..HEAD on branch `claude/yoo-7f546b`.
- **Checks:** `check.bat` passes; regression 585 passed, 0 failed; `backup-check` clean; `roundtrip` 33/33; e2e run one by one (girvi, daybook, bill-pdf, barcode-scan, supplier-profile, excel-export) all passed. Bug-pattern reviewer and invariant tester ran on each batch; security auditor ran on the whole range.
- **Security fixes applied after the audit:** bill-PDF frame sandboxed; SRI hashes + crossorigin on jsPDF 2.5.1, html5-qrcode 2.3.8, html2canvas 1.4.1 (hashes taken from cdnjs on 20 Nov, trust on first use); guardWrite on Girvi ledger entries; manager/owner check on Assign Karigar; money accounts owner-only; a financier typed into a failed Girvi create is rolled back; html2canvas load failure no longer stalls the PDF button.
- **Still open (needs Tanish's word / a deploy):** (1) `store-proxy/role-check.ts` has no server-side guard for `girviCfg.financiers`, `dayBook.accounts`, `supplierPayments`, girvi `topup`; staff also still RECEIVE them in the one-blob shop data (finding 4 design limit). Live is `ROLE_CHECK_MODE=log` anyway. (2) CDN libraries need Tanish's sign-off (jsPDF, html5-qrcode new). (3) `_headers` CSP is report-only. (4) Estimate-negative: display fixed (red "Est. loss", no minus sign; dash for zero) in the order pipeline total and the purchase wastage card, but the calculation in `orderProfitEst` is unchanged (suspect it subtracts making charge as cost); needs Tanish's screenshot to know if that is what he saw. (5) Karigar data not in the Excel export. (6) Renewal screen and closed-loan card show the original principal, not topped-up; financier interest ignores top-ups.
- **NOT verified:** nothing opened on a real phone; camera scan, phone share sheet, printed tag, real Excel/Word opening of the .xlsx not tried; live deploy not done; jewelos-readiness-auditor and jewelos-deploy-verifier not run (release-time).
- → FOR COWORK: nothing — FYI only. (Do not deploy; Tanish decides.)
- → FOR TANISH: test on your phone (stock eye, adjust button, top-up, financier, day book accounts, supplier profile, PDF share, scan a printed label, Excel export), then say 'deploy' and send the estimate-negative screenshot.

### 2026-11-20 (two-hundred-and-forty-seventh entry) - Claude Code (Sonnet) - Tanish's 14-item list: eng plan agreed (3 batches), Batch A built and committed, NOT deployed
- **Plan (Tanish chose A, 20 Nov):** Batch A cosmetic/low-risk; Batch B money (Girvi top-up as a new payment type `topup` beside `refund` in `girviLedgerState`, financier profiles linked by `financierId` not copied, interest-per-payment timeline view, Day Book categories + a separate Money Accounts ledger for GPay/UPI, never inside cash closing); Batch C new tech (real PDF bill, real barcode + camera scan on Android and iOS, supplier profile, multi-sheet Excel). Day Book 'installed' = remove the preset debit categories (electricity, owner etc) per Tanish.
- **Batch A built:** eye toggle on dashboard Stock Value (hidden by default); smaller phone stock cards (CSS); 'Adjust balance as discount' button for balances up to Rs 2,000 (writes into `#s-disc`, role cap still applies; staff over their cap get 'Needs owner approval', Tanish said leave it); order pipeline now New/Making/Ready/Done (old list used keys no order has); delivered AND billed orders hidden from the main list (filter 'Done (delivered)' shows them); Assign to Karigar is a form (`openAssignKarigarModal`) not pop-ups, `assignOrderToKarigar(ordId, ans)` keeps the prompt path for the tests; Girvi ornament photos behind 'View photos of the ornament' with a zoom viewer.
- **Not done in A:** estimate-negative (needs a screenshot; suspect `orderProfitEst` subtracts making charge as cost); Ledger button to Financier button (needs Batch B); issue/receive metal pop-ups still prompt(); capital chart in Reports still shows stock as a share of capital.
- **Checks:** check.bat tests and syntax passed; regression 571 passed, 0 failed (2 new tests: karigar form, adjust-as-discount incl. GST and cap); bug-pattern reviewer no violations; invariant tester wrote the adjust test. `checks/globals.json` regenerated by the check run.
- **NOT verified:** nothing opened on a real phone/browser; `npm run test:e2e` not run; APP_BUILD and sw cache NOT bumped (deploy-time).
- → FOR COWORK: nothing — FYI only.

### 2026-11-20 (two-hundred-and-forty-sixth entry) - Claude Code (Sonnet) - F1 built: optional "Extra interest after 1 year" Girvi switch. UNCOMMITTED in worktree `claude/yoo-7f546b`, NOT deployed, no migration
- **Decision (Tanish, 20 Nov):** after 1 year the rate goes up by 1 percentage point per month (2% to 3%); the WHOLE loan is repriced from day 1; applies to existing loans too (his option 2, chosen over "new loans only" after the retroactive-increase warning); shop-level switch, OFF by default, bump size editable (0.1 to 5).
- **What changed:** `girviEffectiveLoan()` in `js/04-orders-detail.js` returns a copy of the loan with a higher `interestRate` when `S.girviCfg.extraAfterYear` is on and the loan is over 365 days (exactly 365 is not). Called by one line at the top of `girviLedgerState`; the waterfall below is untouched. Yearly loans get +12 x points. A closed loan is judged by its age at `closedAt` (over 365 days then = keeps the higher rate; no `closedAt` = never repriced), so its replay matches what was charged; turning the switch off later still changes closed-loan replays. `girviMonthlyInterest` uses the same effective loan. New `S.girviCfg` is saved/loaded at the six `purchaseCfg` sites plus `checks/roundtrip.js`. Owner-only checkbox card on the Girvi tab (`girviCfgRender`, `girviSetCfg`, `#girvi-cfg-card` in `index.html`).
- **Checks run:** syntax clean; regression 569 passed, 0 failed (567 before + 2 new Girvi tests); `backup-check` clean; `roundtrip` 33/33 (was 32); loadorder and unescaped-ids none. `checks/globals.json` restored. Agents: bug-pattern-reviewer, invariant-tester ran.
- **NOT verified:** `check.bat` as one run (this shell cannot launch it; pieces run by hand); `npm run test:e2e`; clicking the new card in a browser; the owner-only gate.
- **Known gaps:** card and detail rate labels (`js/04:~1845`, `js/07:1034,1338`, `js/08:362,1136`) still show the BASE rate while the ledger charges the higher one. Turning the switch on changes interest, outstanding and past payment splits for existing open loans, and any Day Book / P&L figure derived from them. Customer-facing before first use.
- → FOR COWORK: nothing yet. Ask 2 or 3 real jewellers whether they want this switch before anyone turns it on for a customer shop.
- → FOR TANISH: say "commit" to commit it, and decide whether the rate labels should show the higher rate once a loan is past a year.

### 2026-11-20 (two-hundred-and-forty-ninth entry) - Claude Code (Sonnet) - R36 merged into LOCAL main (`b1bc96f`, merge commit). NOT pushed, deployed or migrated; `ROLE_CHECK_MODE` untouched (`log`)

- **Merged:** `claude/r36-role-check` (R36 rules `5cdb9dc`, fix queue doc `4c40886`) into local `main` at Tanish's word.
- **Tests on main after the merge:** syntax clean on 13 files; regression 567/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, role-check 50/0; all 6 SQL tests exit 0; backup-check OK; roundtrip PASS 32/32. Not re-run on main: loadorder, unescaped-ids, making-basis, e2e (last results are in the 248th entry; e2e never run for R36).
- **Opus review done (on `5cdb9dc`):** safe to merge in log mode; NOT safe for `enforce`. Blockers F1-F4 and the rest are queued in `docs/R36-FIX-QUEUE.md`, ON HOLD until Tanish says "start R36 fixes".
- **Do not** set `ROLE_CHECK_MODE=enforce`. A log-mode `store-proxy` deploy needs Tanish's word (and `/careful` first); the live `store-proxy` is still the old version without the R36 rules.

-> FOR COWORK: read-only live-data checks listed in `docs/R36-FIX-QUEUE.md` section G (text `costRate`; blobs with no `dayBook.reopens` or `rates`).
-> FOR TANISH: the fix queue waits for your "start R36 fixes"; say "deploy store-proxy in log mode" when ready.

### 2026-11-20 (two-hundred-and-forty-eighth entry) - Claude Code (Sonnet) - R36 on branch `claude/r36-role-check`: server role-check rules for rates, product delete, Day Book entries, costs. NOT merged, deployed or pushed; `ROLE_CHECK_MODE` untouched (still `log`)

- **Rules added** (`supabase/functions/store-proxy/role-check.ts`; plan `docs/ROLE-CHECK-R36-PLAN.md`): (1) rates owner-only for the manager too, no new rate key except the old-name fill (`gold22` to `g22`); (2) products: a non-owner deletes none, changes no product's metal or cost, and a new product carries a cost only as a returned piece (names its bill and item, same save marks the item returned, same metal, one product per item); duplicate or id-less products refused; cost must be a real number; (3) Day Book: no entry removed or edited in place, a manager only voids (reason, open day), staff add nothing by hand, a correction entry needs a matching new restatement row on a stored close; (4) sale items: a new or edited bill's item cost must be 0, the product's cost, the item's earlier cost, or a cost an earlier bill of that product (same metal) holds; the line's metal must be the product's.
- **Client:** `addProduct()` (`js/02` ~663) reads the cost field only when `canSeeProfit()`.
- **Two security-audit rounds** (`jewelos-security-auditor`): round 1 found 8 bypasses and 2 false refusals; round 2 found 5 more bypasses and 1 partial false refusal. All fixed except the ones below. Each fix has a test that fails on the old code (12 of 50 role-check tests fail on `HEAD`).
- **Tests (this tree):** role-check 50/0 (1131 replay flows, 2543 fuzz operations, 0 refusals), regression 567/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, all 6 SQL tests exit 0, backup-check and roundtrip clean, making-basis pass, loadorder and unescaped-ids none, syntax clean on 13 files. `jewelos-bug-pattern-reviewer` on the `js/02` line: nothing. `jewelos-invariant-tester` added 2 tests.
- **NOT verified / open (enforce must wait for these):**
  - **Opus review of the rule code is NOT done.** Both auditors said this auth and per-shop-data change needs it before merge.
  - **`tests/cowork-live-check.js` fails** ("first recordSale() call actually saved a sale", GST % missing toast). Not in `check.bat`; looks unrelated to R36 (my `js/` change is one line in `addProduct`) but I could not run it on clean `HEAD` (permission denied), so it is unconfirmed.
  - `check.bat` will not launch from this shell; I ran its steps by hand. `npm run test:e2e` not run (needs the env file; no sale flow changed on the client). No browser or phone check. Scope, handlers, ids, css and unquoted-args hit lists not diffed against the last run.
  - **Live logs:** Supabase function logs only reach back to 19 Nov and hold no `role-check` lines (no non-owner saves seen), so there is NO false-positive baseline yet. The log-mode deploy is the real test.
  - **Known holes left open:** a manager can still rewrite an existing close's own figures (design doc gap), so a forged correction is only partly closed; a manager Edit Bill can repoint a line to a cheaper product of the same metal; a costed product sold with cost 0 is allowed (understates profit); `stoneCost` and `karigarCost` on items are unchecked; purity is not compared (Edit Product changes it legitimately).
  - **Known false refusals under enforce:** an offline bill for a one-of-a-kind piece that the owner re-costs or deletes before the phone syncs has no earlier bill to match, so the replay is refused and the phone sets the bill aside; a shop whose stored blob has no `rates` makes every staff and manager save refuse; a staff device that opens the Day Book after a stale close is refused each time (already true before R36, `staff_close`; the client sweep should skip staff).
  - Not checked: whether live shops hold text `costRate` on old sale items (a refund of one would make a text product cost and be refused).
- **Recommendation:** do not set `enforce`. Next: Opus review, then deploy `store-proxy` in `log` mode (needs Tanish's word, `/careful` first), read the logs for a few days, then decide.

-> FOR COWORK: nothing to do until a log-mode deploy; then read the function logs for `role-check` lines and list any `code=` seen.
-> FOR TANISH: say "merge R36" to merge the branch into local main, and say whether to deploy `store-proxy` in log mode; Opus review of the rules is still owed.

### 2026-11-20 (two-hundred-and-forty-seventh entry) - Claude Code (Sonnet) - R35 item 4 closed: `/context` numbers recorded. Docs only, no app code

- **Fresh session after `/clear`:** 47.5k of 1m tokens (5%). Fixed overhead (no messages): system prompt 4.3k, system tools 15.5k, MCP instructions 4k, custom agents 3.2k (35 agents), memory files 5.5k, skills 9.9k (428 skills).
- **After one HANDOFF read:** 98.5k (10%); messages 55.4k. Most of that was reading HANDOFF.md.
- **Deferred MCP tools:** 653.6k "if all loaded" (770 tools; CodeRabbit 221k, Vercel 219k, Canva 53k, Figma 42k, Gmail 31k). Loaded on demand only, so they do not cost context until used.
- **No before/after delta:** no baseline was taken before the 20 Nov plugin disable, so the effect of that cleanup is not measurable. Not checked: whether the status line renders in a live session.

-> FOR COWORK: nothing - FYI only.
-> FOR TANISH: R35 item 4 is done; only the status-line check after a restart is left.

### 2026-11-20 (two-hundred-and-forty-sixth entry) - Claude Code (Sonnet) - R35 workflow hardening on branch `claude/r35-tooling`; tooling and docs only, no app code

- **Permissions** (`.claude/settings.json`): ask for `npx wrangler deploy*`, `npx wrangler rollback*`, `supabase db push/migration/reset`, the Supabase `apply_migration` tool, `git push*`, `git merge*`. Deny `rm -rf*`, `git push --force/-f*`, `git reset --hard*`, the e2e test env file, `cat/type` of env files, any `dangerously-skip-permissions`. Allow `node --check`, `node tests/*`, `node checks/*`, `npm run test:e2e`, read-only git. Deny wins over ask over allow. `settings.local.json` still allows `npx wrangler deploy`; the project-level ask should still prompt, but I did not test that.
- **Syntax hook:** already existed (`.claude/hooks/js-guard.js`: `node --check`, ES5 parse, regression suite). Nothing added; now listed in `tools/README.md`.
- **HANDOFF.md:** 261 KB to 67 KB. Entries from the 228th back to 5 Nov moved verbatim to `docs/handoff-archive/HANDOFF-LOG-through-2026-11-14.md`. Kept NOW, WAITING ON TANISH, newest 15. Pointer line at the top. No workflow or CLAUDE.md link pointed at a moved entry.
- **Context audit:** `/context` is interactive; I could not run it, so there are NO before/after token numbers. In `.claude/settings.local.json` (gitignored) I disabled `huggingface-skills`, `mattpocock-skills`, `n8n-knowledge` (inline and synced). Most other unused plugins were already off at user level. Not disabled, ids unknown: the `data`, `product-management`, `nvidia-skills`, `ai-mentor` skills and claude.ai connectors (Canva, Figma, Vercel, Netlify, Stripe).
- **Scope noise:** `checks/scope.js` now writes `.tmp/globals.json` (gitignored); `handlers.js` reads it. `checks/globals.json` untracked. Learned line in `workflows/ship-batch.md`; CLAUDE.md Map line, `checks/README.md`, `tools/README.md` updated. A full run of the checks leaves the tree clean.
- **Status line:** `.claude/statusline.js` shows branch and `ctx NN%`, `COMPACT` from 60%. Tested with sample input only; not seen in a live session.
- **Tests:** syntax OK on all 13 js files; regression 567/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, role-check 39/0; backup-check and roundtrip PASS. e2e not run (no app code). `ROLE_CHECK_MODE` untouched.
- **Note:** `.claude/settings.json` had Tanish's uncommitted plugin-enable lines (ponytail, karpathy, taste-skill). I committed only my hunks; his lines are still uncommitted in the working copy.

-> FOR COWORK: nothing - FYI only.
-> FOR TANISH: R35 is merged into local main (`7acebcd`, not pushed); run `/context` and tell me the number to finish item 4; check the status line shows after a restart.

### 2026-11-19 (two-hundred-and-forty-fifth entry) - Claude Code (Sonnet) - batch76 DEPLOYED to the Cloudflare worker and verified live (Tanish said "deploy batch76"). `ROLE_CHECK_MODE` untouched; nothing pushed to GitHub; no migration
**Deployed:** `node build-cf-deploy-stage.js batch76` (19 public files) then `npx wrangler deploy` from `E:\jewelos`. Version ID `7ccb9598-0692-48c6-839e-b82ac302bac1`, commit `80e8a35`. `APP_BUILD` 76, `sw.js` cache `jewelos-v31`, `docs/CHANGES-batch76.md`. Content: R30 to R34 (see 243rd entry).
**Checks before deploy:** the 244th entry's full suite on merged main (regression 567/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, role-check 39/0, 6 SQL tests, backup-check, roundtrip 32/32, AST checks) plus the e2e 29/0 on the branch. `jewelos-security-auditor`: no confirmed blocker. Dry run clean.
**Verified live (`jewelos-deploy-verifier`):** every served file SHA-256-identical to the staged copy (19 files, `/` for index.html); `jewelos-v31`, `APP_BUILD = 76`, `mixedCostNote` present; `/wrangler.jsonc` and `/.wrangler/` 404. One edge only; installed phones update on their next visit. The live worker version ID itself was not read back (bytes only).
**Security audit, not blockers (for Tanish to know):** (1) Cost hiding is display-only: every role's browser still downloads `products[].costRate` and the sale-item cost copy; do NOT tell shops managers or staff cannot see costs. (2) `store-proxy` role-check (log mode) has no rules for R30-R34: owner-only rates and product delete, staff Day Book entries, non-owner `costRate` edits (a non-owner can send a bad cost and distort profit). Needs an Opus-reviewed round before `enforce`. (3) `addProduct()` (`js/02` ~663) reads the cost field for any role (field is hidden and cleared, so safe in normal use); add a `canSeeProfit()` check. (4) `npm audit` not run.
**Not verified:** a real phone or real manager/staff/read-only login on the live build; `/CHANGELOG.md` is publicly served (intended?).
**Rollback:** redeploy batch75: commit `c1a9d7e`, version `37cdfcaf-44aa-4480-97cc-5d29bd37d58a` (`node build-cf-deploy-stage.js batch75` from that commit, then `npx wrangler deploy`).
→ FOR COWORK: walk owner, manager, staff and read-only on the live build (build 76): bill preview fits at 360 and 390, "DAY BOOK" label, a mixed-cost shop's P&L and digest, Reports sideways scroll for manager and read-only.
→ FOR TANISH: batch76 is live. Say if you want the `addProduct` cost check and the server role-check round planned.

### 2026-11-19 (two-hundred-and-forty-fourth entry) - Claude Code (Sonnet) - R34 merged into LOCAL main (fast-forward to `a4e8869`). NOT deployed, pushed or migrated
**Merged:** `claude/r30-role-fixes` (R30, R32, R33, R34) into local `main`. Last commit before the merge: Category table (dashboard row and Reports table) shows a dash, not Rs 0, when every sale in the category is cost-missing (+1 regression test).
**Tests on main after the merge:** regression 567/0, karigar-v2 344/0, karigar-ledger-client 91/0, edge-functions 94/0, role-check 39/0, all 6 SQL tests pass, backup-check OK, roundtrip PASS 32/32, making-basis pass, loadorder none, unescaped-ids none, syntax clean. e2e NOT re-run on main (last: 29/0 on the branch, before the Category-dash commit).
**Stash (needs Tanish):** main's `checks/globals.json` had another session's uncommitted edits, which blocked the merge. Stashed it (`git stash push -u -m r34-merge -- checks/globals.json`, stash `35429ee6b693254e5fdf981d1d683c04a3da7ec4`, `stash@{0}`), merged, then `git stash apply` hit 11 conflict hunks; resolved by keeping both sides. File is valid JSON; `shopHasNoCosts`, `NO_COST_MSG`, `saleItemCostMissing` and the R34 names (`mixedCostNote`, `monthCostUnknown`, `costedRevenue`, `weekCostUnknown`) are present. Four names from the stash are not in the result: `_origOpenInvoiceModal`, `saleForButton`, `saleId`, `waBtn` (R30 C1 removed that code; no use found in `js/` for the first, second and fourth; `saleId` is a generic name and was not grepped). `checks/globals.json` is still uncommitted in `E:\jewelos`. **UPDATE 19 Nov: Tanish said "drop the stash"; stash `35429ee6` DROPPED (matched by SHA).** `checks/globals.json` stays uncommitted in `E:\jewelos`.
**NOT verified:** e2e on main; the other session's intent for `checks/globals.json`; real phone and real manager/staff/read-only logins (see 243rd entry).
→ FOR COWORK: nothing to do for the merge; walk the 243rd entry's items when you next test.
→ FOR TANISH: Merge done. Say deploy for batch76.

### 2026-11-19 (two-hundred-and-forty-third entry) - Claude Code (Sonnet) - R34 on branch `claude/r30-role-fixes`. NOT merged, deployed, pushed or migrated; `ROLE_CHECK_MODE` untouched. Client only
**A. Bill Preview fit: root cause found.** The R32 phone CSS (invoice scale, "DAY BOOK" label, metric font) sat INSIDE the `@media (hover:hover) and (pointer:fine)` block in `index.html`, so it never applied on a phone (touch = coarse pointer, no hover). My 242nd-entry measurement used a desktop-pointer browser, which is why it looked fine. Moved the three rules out, to just above that block. Only one code path exists (`openInvoiceModal`, used by Sale preview, Home recent activity and Customers View Bill), so all paths are fixed together. Measured with touch emulation (new `tests/e2e/layout-phone.spec.js`, owner login; GST and memo):
- BEFORE, 390 and 360: frame scaled nothing, invoice table right edge 593px inside a 342px (390) / 312px (360) frame = clipped.
- AFTER: 390: frame 342, scale 0.475, table right edge 679 of 720, no page overflow. 360: frame 312, scale 0.433, same 679 of 720, no overflow. Printed output untouched.
**B.** "DAY BOOK" cut at 360: same cause, fixed (test fails before, passes after). Reports sideways scroll: NOT reproduced (owner, and owner session switched to manager/staff/readonly, at 390 and 360: 0px overflow on every tab). It may have been the same CSS cause (metric values); not proven. Real manager data not seen.
**C.** Mixed shop: new `mixedCostNote()`, `costedRevenue()`, `noCostGst` in `calcMonthProfit`/`calcAllTimeProfit` (`js/01`). P&L card, PDF (month and all-time), digest and WhatsApp show "Sales with cost missing (not in profit): Rs X (N sales)"; the GST row then counts costed sales only, so Revenue - missing - cost - GST = profit (tested, incl. refunds). WhatsApp margin now divides by revenue of costed sales. Shops with no costs at all still show the NO_COST message instead.
**D.** Top Customers: "Profit: cost missing" (or the figure plus "(N sales cost missing)"). Week-over-Week: dash for a week whose sales are all cost-unknown. Dashboard Today's Profit: "Cost missing" tile, or figure plus note when some sales are unknown. Reports 6-month chart and Settings trend: no profit bar and no 0% label for such months.
**E.** Refund return product `RET-` now gets `costRate` (sale snapshot first, source product as fallback; none if neither). **F.** nocost filter lists all metals with "Gold N, Silver M" note. **G.** read-only: Sold toggle, Add Payment, Mark as Paid, Remind hidden; payment modal, submit, mark-paid, Sold toggle say "view-only account". **H.** `ep-costrate` cleared for non-owner (and `f-costrate` on Add product); the field stays in the DOM but empty. **I.** CONFIRMED real: `HU1001AB` (8 chars) failed `validateHUID` and blocked Edit product. Now an unchanged legacy HUID only warns and the cost saves; a newly typed bad HUID is still refused.
**Tests (this tree, just run):** regression 566/0 (+9 R34, all fail without the fix), karigar-v2 344/0, karigar-ledger-client 91/0, role-check 39/0, edge-functions 94/0, all 6 SQL tests pass, backup-check OK, roundtrip PASS 32/32, making-basis pass, loadorder none, unescaped-ids none, scope: only old html2canvas/TextEncoder/Razorpay and implicit globals; `npm run test:e2e` equivalent (login file in main checkout, values never printed): 29 passed, 0 failed (23 old + 6 new layout). `jewelos-bug-pattern-reviewer`: no defects. `jewelos-invariant-tester`: added one refund-on-cost-missing-sale test.
**NOT verified:** no real phone or real manager/staff/read-only login (roles simulated on the owner session); Reports sideways scroll not reproduced; PDF only source-checked, not rendered; `jewelos-security-auditor` and an Opus review of the profit arithmetic (MODEL-POLICY 🔴) not run; Week-over-Week and the on-screen All-Time card show no cost-missing note (presentation only). Reviewer noted `RET-` product has no `unitWeight` (looks older than R34, not checked).
→ FOR COWORK: re-walk the Bill Preview on the phone profile (owner, manager, staff; GST and memo; 390 and 360) and a mixed-cost shop's P&L, PDF, digest. Re-check Reports sideways scroll for manager/read-only.
→ FOR TANISH: say "go to merge claude/r30-role-fixes".

### 2026-11-18 (two-hundred-and-forty-second entry) - Claude Code (Sonnet) - R33 on branch `claude/r30-role-fixes`. NOT merged, deployed, pushed or migrated; `ROLE_CHECK_MODE` untouched. Client only
**Housekeeping:** the 241st entry says R32 was "committed". It was NOT: R32 sat staged in the working tree. R32 and R33 are committed together now (see git log).
**1. e2e ran.** Through the login file in the main checkout (values never printed): `npm run test:e2e` equivalent = 23 passed, 0 failed (4.4 min), shop `77c4aefe`.
**2a. Cost snapshot (done).** A sale item now carries `costRate` and `costSnap:true`, copied from the product at sale time (`js/02` near the stock item builder). `saleItemCost` uses the snapshot first; `saleItemCostMissing` keeps a sale "cost unknown" if the snapshot was empty. So entering a cost later, or deleting the product, does not change a snapshotted sale. Old sales (no `costSnap`) keep today's lookup, not rewritten. Consequence: a sale made while the cost was blank stays "cost missing" even after the owner adds the cost.
**3. No-cost shops (done).** `shopHasNoCosts()` (products exist, none has `costRate>0`) and `NO_COST_MSG` ("Add product costs to see profit") in `js/01`. Replaced the profit figure on: Dashboard Today's Profit tile, Reports Profit tile (with a link to the nocost filter), Reports P&L card, Reports 6-month chart (profit bars hidden), Analytics trend (note, no margin %), Category tables (profit column), Home digest and WhatsApp summary, PDF business report (`_pv`), the margin insight. The Dashboard "N products have no cost" note already links to the nocost filter (R32). Order "Est. profit" is quote-based, left alone.
**4. R32 items, each:**
- Day Book purchase lines folded for staff and manager (screen, Print, WhatsApp): DONE. `dbStaffMaskGirvi` folds `src:'purchase'`; print and WhatsApp read `dbDayView`. Test "R32 4" checks totals reconcile.
- Manager karigar line has no name: DONE (`dbSeesKarigarNames`, owner only; amount stays).
- Day Book footer names Girvi only for owner: DONE (`js/10` ~1063).
- Read-only sees Home, Stock, Customers, Reports; no action buttons; refusal message: DONE. `saveToCloud` toasts "View-only account: nothing was saved" (`js/01` line 240); `guardWrite` says "view-only account" for the others. Known issue (e) confirmed in code, not seen on a screen.
- Lone full-width Stock button: DONE in R32 (`js/05` ~675 hides the whole sub-tab row for non-owner; selector is positional `#panel-inventory > .metal-tabs`, fragile if panel order changes). I briefly added a duplicate id-based hide and removed it again.
- Read-only rate boxes plain text: DONE (`rate-ro` class, `js/02` ~253). Code only, not screenshotted.
- `editProd()` refused for staff and read-only: DONE (`guardWrite` first line, `js/03` 841).
- Four globals in `checks/globals.json`: DONE (R32) plus my two new ones `shopHasNoCosts`, `NO_COST_MSG`. The file already had large unrelated churn from another session; I added only my two lines.
- Invoice in the preview at 360 and 390: DONE, browser-measured: no page overflow, invoice table right edge 679 of 720 (all columns inside), "INV-5912" on one line, scale 0.43 and 0.475. Printed output not touched. Text in the preview is small on a 360 phone (that is the scaling).
**Tests (this tree, just run):** regression 553/0 (+2 R33), karigar-v2 344/0, karigar-ledger-client 91/0, role-check 39/0, edge-functions 94/0, SQL tests all pass, e2e 23/0. AST checks (run with NODE_PATH to the main checkout's modules): scope shows only the old html2canvas/TextEncoder/Razorpay and implicit-global entries, nothing of mine; handlers, css, ids, loadorder (none), unescaped-ids (none), making-basis PASS, unquoted-args same sites; backup-check OK; roundtrip PASS 32 of 32.
**NOT verified:** no real phone; no screenshot of the no-cost Dashboard/Reports views (logic and source wiring tested, not clicked through; the e2e shop is a no-cost shop, so it is the right place for Cowork to look); a read-only login not clicked through; `invoice` print not checked on paper; `jewelos-invariant-tester` not run.
→ FOR COWORK: walk the e2e shop `77c4aefe` (it has no costs): Dashboard, Reports (tile, P&L, chart), Analytics, digest should all say "Add product costs to see profit"; then add one cost and see the normal view return.
→ FOR TANISH: say "go" to merge `claude/r30-role-fixes`.

### 2026-11-18 (two-hundred-and-forty-first entry) - Claude Code (Sonnet) - R32 on branch `claude/r30-role-fixes` (committed). NOT merged, deployed or migrated
**What changed (client only, `js/` and `index.html`):**
- **Read-only role.** A read-only user is now refused on every write path: `saveToCloud`, `recordSale`, `addProduct`, `toggleAdd`, customer add and edit. Tabs are limited to Home, Stock, Customers, Reports. `isStaff()` now includes read-only, so the staff hiding rules apply to them too.
- **Phone bill preview.** At 520px wide or less the bill preview is scaled down to fit the screen (`fitInvoiceFrame`).
- **Cost missing.** A stock item whose product has no `costRate` is now "cost unknown". It is never costed at the sale rate. It is flagged, and left out of profit and margin totals (`calcSaleProfit`, `calcMonthProfit`, `calcAllTimeProfit`, `calcRefundAdj`). Inventory has a new filter, "nocost". The cost field on Edit product is owner-only.
- **Day Book.** The fold (staff-style masking) now also applies to manager and staff.
- **Customers.** `upsertCustomer` never renames an existing customer. Editing a customer to a phone number that another customer has is refused.
- **Layout and smaller fixes.** 360px layout fixes. Delete product is owner-only. The balance-due row is hidden when the bill is settled.

**Live consequence:** none yet, nothing is deployed. Once live, owner profit and margin figures will drop for sales of items with no cost, because those items stop being counted at the sale rate. Tanish will see this on his own numbers.

**Tests (this tree):** `check.bat` printed "Tests and syntax passed". regression 551/0, edge-functions 94/0, karigar-v2 344/0, karigar-ledger-client 91/0, SQL tests pass. backup-check and roundtrip PASS.
**NOT verified:** no UI or phone check, no `npm run test:e2e`, not deployed.

**Known issues, for Tanish:**
- (a) **Needs Tanish's decision.** `saleItemCostMissing` reads the product's CURRENT `costRate`, not a copy saved at sale time. So entering a cost later, or deleting the product, changes the profit of old sales (a deleted product falls back to the sale rate). Fix: save `costRate` onto the sale item when the sale is made.
- (b) `js/05-auth-login.js` `patchRoleGuards` wraps `window.deleteProduct`, which does not exist. Dead code, was already there. The real guard is the owner check in `delProd`.
- (c) `tests/cowork-live-check.js` fails on HEAD too (GST % validation, stale setup). `check.bat` does not run it.
- (d) This worktree's `checks/` has no `node_modules`, so the check scripts needed `NODE_PATH` pointed at the main checkout.
- (e) Not confirmed whether a read-only login triggers a "View-only" toast from `saveToCloud`.

→ FOR COWORK: nothing — FYI only; Tanish to decide issue (a) (snapshot `costRate` onto the sale item, yes or no).

### 2026-11-18 (two-hundred-and-fortieth entry) - Claude Code (Sonnet) - R30 role fixes on branch `claude/r30-role-fixes` (off `main` cd59c2f, build 75). NOT deployed, pushed, merged or migrated; `ROLE_CHECK_MODE` untouched
**Changed per item (client only, in `js/` and `index.html`):**
- A1 `saveEditProd` refuses staff (`guardWrite`); Stock menu hides Edit/Adjust/Delete for staff. A2 Adjust Stock (open and submit), `dbSetOpening`, `dbAddEntry` refuse staff (`staff-blocked`, plain-words text); "+ Add Entry" and the Day Book setup card hidden for staff. Also (found by the security review) `dbVoidEntry` and `dbCorrectCount` refuse staff and their buttons are hidden. A3 `dbStaffMaskGirvi` now folds `src:'karigar'` lines into "Other cash movements"; totals unchanged (test).
- B1 Team tab hidden and `showSettingsTab('team')` refused for non-owner; "You" only on your own row. B2 Purchases sub-tab, Today's Purchase tile, all `09-purchases.js` guards and the Add-product cost field now use `canSeeProfit()` (owner only). B3 rates owner-only (`saveRates`, read-only boxes, no "Edit" wording, needRatesFirst text). B4 PDF Report button hidden for manager; staff Settings gear hidden; Edit/Refund/Void hidden on closed-day bills for a manager (`canChangeBill`). B5 preview button reads Void for manager. B6 Edit Bill uses `askReason` for manager (`saveEditBill(reasonArg)`); the owner is not asked, so owner edits now store the reason "Edited" (the optional inline box is gone). B7 Reports "View" cell sticky (`.col-stick-r`).
- C1 `patchBillWhatsApp` removed: preview modal 252px to 390px at 390 and 360 (browser-measured before and after). C2 first payment row always renders (Cash, follows the amount due until typed in); "Record as unpaid?" confirm when nothing is paid. C3 amount box min 110px (147px measured). C4 toast moved to the top on phones, labels stay on one line, STAFF pill hidden on phones (sub-line already says it), sub-line may wrap.
- D1 typing over an attached SKU detaches the item (browser-verified). D2 phone must be a 10-digit Indian mobile on Add and Edit customer, stored normalised; customers matched by normalised phone (`custPhoneKey`). D3 "Girvi account" only when the customer has girvi.
- D4 (note only): quantity exists (`p.qty`, `unitWeight`, sale qty, Adjust Stock, and purchase-bill "add to stock" takes a qty). Add product hardcodes `qty:1, _origQty:1` (`js/02` near line 655). A qty box would touch: the add form, the add function (weight = unitWeight x qty), the net-vs-gross weight check, the stock-movement entry, tests. Bulk lots today: purchase bill with qty, or add then Adjust Stock. Not built.
- D5 (known limits, not changed): custom/handmade items are costed at the market gold rate (no metal margin); old gold taken in exchange is not tracked as stock. Also: a manager-added product now has `costRate` 0 (cost field hidden), so owner profit counts its metal at zero margin.
- E1 retested with 5 new karigar tests: one clean tap on Give metal = 1 ISSUE (blob path, ledger flag off); two quick taps while the save is in flight = 1; a repeat tap after finish on the same sheet = 1 (opId); `kgAddEntry` with the same opId twice = 1; two separate openings = 2 (correct). No double entry found; the earlier report was most likely the sheet opened twice. Not tested: ledger flag ON via the Give sheet (it refuses new entries while the flag is on, existing design).

**Tests (this tree, run just now):** syntax ok; regression 547/0 (was 536; +11 R30); karigar-v2 344/0 (was 339; +5); karigar-ledger-client 91/0; role-check 39/0; edge-functions 94/0; sql-kg-ledger, sql-store-history, sql-rls-auto-enable pass; the 10 AST checks run from a scratch copy (acorn installed in scratch) against `main`: only difference is the `.wa-btn-injected` flags gone; backup-check and roundtrip clean (32 of 32). Existing tests changed on purpose: three asserted that a manager sees purchases, the old staff rates message, and the manager inline edit reason; two partial-sale tests now answer the unpaid confirm; manager `saveEditBill()` calls now pass a reason.
**Role leak scan (browser, 390px; seeded cost 6123, purchase 91357, karigar "Zorro" 4321; every tab, stock add and edit forms, bill preview, printed invoice gst and memo, customer history, Day Book lines):** manager and staff see no cost, purchase total or profit word. Manager still sees: karigar order-payment lines with the name in the Day Book and the Karigars tab (existing policy: only advances are masked), and Day Book "Purchase PB-x" cash lines with amounts (staff too; no supplier name; needed for the cash count). Staff Day Book: no karigar name, one folded line (a day with a single karigar line shows that amount, as girvi already did). The word "margin" in invoice HTML is CSS.
**Layout screenshots:** bill preview and Reports at 390 and 360; C2, C3, C4 at 390 only. Taken in scratch, not committed.
**Reviews:** `jewelos-bug-pattern-reviewer`: one real finding (customer notes lookup used exact phone), fixed. `jewelos-security-auditor`: no blocker for this branch, but READ: every gate above is client-only. The server does not enforce them (no `role-check.ts` rule for Day Book entries, opening or void, staff product price fields, manager rates, purchases), and `ROLE_CHECK_MODE` is `log` anyway, so a console user can bypass them. The read-only role is not covered by the new `isStaff()` gates (sees unfolded karigar names, the gear, the menu items). Neither review was an Opus review; both say the Day Book fold and money gates want one before merge.
**NOT verified:** `npm run test:e2e` NOT RUN (needs the test-shop login file, which I do not have; existing specs type into the pay box so they should still fit); no real phone; no printed paper invoice; the unsaved draft bill preview still shows Edit/Refund/Delete as before; the invoice body inside the preview is still wider than 312px at 360 (table clips right columns; not changed).
**Dirty files in `E:\jewelos` not mine:** `checks/globals.json`, `.claude/settings.json`, untracked TO-CLAUDE-CODE-R files and `R29-reviews` (not committed). My new globals (`canChangeBill`, `custPhoneKey`, `detachSaleItemIfSkuChanged`, `_recordSaleDupCheck`) are not in `checks/globals.json`; the scope check did not flag them.
→ FOR COWORK: walk manager and staff on a local build of this branch (Sale, Day Book, Stock, Reports); run `npm run test:e2e` with the test-shop file; decide whether to add server rules (Day Book entries, opening and void, staff product price fields, manager rates) before any `enforce`.
→ FOR TANISH: nothing urgent. Say go to merge `claude/r30-role-fixes` into `main`; deploying is a separate yes.
### 2026-11-18 (two-hundred-and-thirty-ninth entry) - Claude Code (Sonnet) - R31: WAT framework (workflows, tools map, CLAUDE.md section) on branch `claude/r31-wat`. Docs and folders only; NOT merged, deployed, pushed or migrated; `ROLE_CHECK_MODE` untouched
**Where:** a new worktree `E:\jewelos\.claude\worktrees\r31-wat`, branch `claude/r31-wat` off `main` (`cd59c2f`). I did not use the worktree I started in (`yoo-08aed0`, branch `claude/r30-role-fixes`): it has uncommitted `js/` and `tests/` changes from another session, which CLAUDE.md says to stop for. R31 touches no code, so a clean tree was safe. The R30 work there is untouched.
**Decision followed (Cowork, Tanish delegated): merge, do not replace.** `CLAUDE.md` got an appended `## WAT: Workflows, Agents, Tools` section; every existing line is unchanged. Diff, `git diff --numstat`: `15 added, 0 removed`, one hunk `@@ -89,0 +90,15 @@` after the last graphify line (CRLF kept). The section says: the three layers in JewelOS terms, look in `tools/README.md` first, the self-improvement loop, update a Learned section after a failure, edit an existing workflow or add a new one only with Tanish's word, and "if a WAT rule conflicts, the JewelOS rule wins" (deliverables to repo / HANDOFF / `TO-CLAUDE-CODE-R*.md`, tools are Node and bat scripts, deploy and migration need his word). It is about 15 lines, not 25: I did not pad it.
**New files:** `workflows/` with `ship-batch.md`, `review-round.md`, `role-walk.md`, `server-role-check.md`, `db-readonly-check.md`, `phone-check.md`, `handoff-entry.md`. Each has Objective, Inputs, Steps, Expected output, Edge cases and failure handling, an empty Learned section, Stop conditions, and the same Safety block (two lines copied word for word from CLAUDE.md; the other five are the standing rules from the R31 brief, because CLAUDE.md does not contain them: no migration/deploy/key rotation without his word, never test on a real shop, delete nothing without his say, `kgLedgerOn` stays OFF, no dark mode). `tools/README.md`: table mapping each step to its existing command, with inputs, output and failure behaviour, plus a gaps table of 6 proposed tools (`role-check-log-summary.js`, `verify-live.js`, a ledger-flag SQL file, `next-handoff-number.js`, `bump-build.js`, `gate.js`). **No script written.** `.gitignore`: `.tmp/` added (3 lines).
**Files changed (`git diff --stat` plus untracked):** `workflows/*` (7), `tools/README.md`, `.gitignore`, `CLAUDE.md`, `HANDOFF.md`. Nothing in `js/`, `tests/`, `supabase/`, `checks/`.
**Commands run to prove they exist (each in this worktree, nothing written outside it):** `node --check js/01-sync-core.js`; `node tests/regression.test.js` **536 passed, 0 failed**; `karigar-v2` **339/0**; `karigar-ledger-client` **91/0**; `edge-functions` **94/0**; `role-check.test.mjs` **39/0**; `sql-kg-ledger`, `sql-store-history`, `sql-rls-auto-enable`, `sql-auth-store-cas`, `sql-inv-counter-floor`, `sql-login-throttle` all passed; `node tools/backup-store.test.js` passed; in `checks/`: `backup-check` OK, `roundtrip` PASS (32 of 32 keys), `making-basis` ALL PASSED, and `scope`, `handlers`, `ids`, `css`, `loadorder`, `unquoted-args`, `unescaped-ids` exit 0 (their lists NOT compared with the last build; no change to code, so nothing could differ); `node build-cf-deploy-stage.js batch75` (20 files; then I deleted the staged folder); `npx wrangler deploy --dry-run` (wrangler 4.164.0, `Read 21 files`, `--dry-run: exiting now.`; no deploy); `npx wrangler rollback --help`; e2e: `playwright test --list` from `E:\jewelos` shows **23 tests in 11 files**; `tests/e2e/static-server.js` exists. These suites need `NODE_PATH` pointing at `E:\jewelos\node_modules` and `checks\node_modules` because the new worktree has no `node_modules`.
**Side effect and fix:** running `checks/scope.js` rewrote `checks/globals.json`; I reverted it (`git checkout`). The workflow says so.
**Not verified:** `check.bat` itself (it ends on `pause`; I ran its steps one by one); `npm run test:e2e` was only LISTED, not run (no code changed, and it writes bills to shop `77c4aefe`); `npx wrangler deploy` and `npx wrangler rollback` were not run (they are Tanish's word); the Supabase MCP tools named in `db-readonly-check.md` (`get_advisors`, `query_logs`, ...) were not called; the `jewelos-deploy-verifier` agent was not run. The text of the role-walk checklist comes from the R29 reports in `E:\jewelos\R29-reviews\` (untracked, Cowork's folder) and `docs/ROLE-CHECK-DESIGN.md`; I did not re-walk anything. The agents named in the workflows were not run (no `js/` change).
**Dirty files in the `E:\jewelos` checkout, not mine, left alone:** `CLAUDE.md` (one added line about installed plugins and `docs/PLUGIN-ROUTING.md`), `HANDOFF.md`, `.claude/settings.json`, `checks/globals.json`, untracked `R29-reviews/`, `TO-CLAUDE-CODE-R10..R31.md`, `WAT-CLAUDE-original.md`. **Merge warning:** that `CLAUDE.md` line sits above my section; if Cowork's edit is committed first, my append still applies (different place), but commit or stash it before merging. I did not commit `TO-CLAUDE-CODE-R31.md` or `WAT-CLAUDE-original.md`.
**Rollback:** nothing shipped. To drop it: delete the branch `claude/r31-wat` and the worktree `.claude/worktrees/r31-wat`.
**Merged (Tanish said yes; Cowork asked me to commit its 238th-entry docs first):** Cowork's plugin-routing edits (`CLAUDE.md` pointer, `docs/PLUGIN-ROUTING.md`, its 238th entry) committed on `main`, then `claude/r31-wat` merged into `main`. Cowork's entry was also numbered 238; mine is renumbered 239th here. Not pushed, not deployed. Tests after the merge are in the next line.
→ FOR COWORK: read `workflows/` and `tools/README.md` on branch `claude/r31-wat` and say what is wrong or missing. Two things need your eye: (1) the criteria in `server-role-check.md` ("a few days" of clean real logs is from the design doc; Tanish has not set a number); (2) `role-walk.md` copies the R29 checks, so tell me if you want any added.
→ FOR TANISH: shall I merge `claude/r31-wat` into local `main`? (docs only, nothing deployed or pushed)

### 2026-11-18 (two-hundred-and-thirty-eighth entry) - Cowork - standing rule added: installed plugins (claude-security, Security Guidance, 42Crunch, PostHog, Sales Enablement Kit, Website Copywriting) and the Cloudflare connector are run by Claude Code or Cowork when needed, without asking Tanish. Docs only; no code, test, deploy, push or migration
**Why:** Tanish installed these on 18 Nov and said he has no time to run them himself ("whenever they are needed, run by you or Claude Code").
**Changed (3 files, not committed, I have no git here):** new `docs/PLUGIN-ROUTING.md` (routing rows plus a "still needs Tanish's yes" list), one pointer line in `CLAUDE.md`, and this file. I could not edit `.claude/rules/agents.md`: the device bridge refuses writes under `.claude/`. If you prefer the rows in `agents.md`, move them from the doc.
**Correction to an earlier claim:** Cowork told Tanish JewelOS has no error telemetry. That was true in the 6 Sep audit but is stale: Sentry already captures crashes (`JEWELOS-2`, 1 Oct). So PostHog would only add usage analytics. The rule therefore keeps PostHog SDK installation behind Tanish's yes.
**Not set up yet:** 42Crunch needs an account and token (`42crunch-setup`). PostHog is enabled but has no project key and no SDK in the client. Neither plugin has been run once. `claude-security` and 42Crunch were not run this session.
**Dirty tree:** `CLAUDE.md`, `docs/PLUGIN-ROUTING.md` and `HANDOFF.md` are modified or new and uncommitted. `checks/globals.json`, `.claude/settings.json` and `TO-CLAUDE-CODE-R10..R17.md` were already dirty from another session and I did not touch them.
→ FOR CLAUDE CODE: commit `docs/PLUGIN-ROUTING.md`, `CLAUDE.md` and this file (docs only). Then, on your next `js/` or `supabase/functions/` change, follow the new plugin rows, and tell Tanish plainly if 42Crunch needs his token.
→ FOR TANISH: nothing urgent. When you have a 42Crunch account, give Claude Code the token (never in chat or in a file). Say yes or no to adding PostHog usage analytics.


### 2026-11-15 (two-hundred-and-thirty-seventh entry) - Claude Code (Sonnet) - batch75 DEPLOYED to the Cloudflare worker and verified live (Tanish said "run the not live"). `ROLE_CHECK_MODE` untouched; nothing pushed to GitHub; no migration
**Deployed:** `npx wrangler deploy` from `E:\jewelos` after `node build-cf-deploy-stage.js batch75` (20 files). Version ID `37cdfcaf-44aa-4480-97cc-5d29bd37d58a`, commit `c1a9d7e`. `APP_BUILD` 75, `sw.js` cache `jewelos-v30`, `docs/CHANGES-batch75.md`. Content: the R29 client guards that were only on `main` (closed-day bill refused for staff and manager; staff cannot reverse a payment; offline bills the server refuses are set aside on the phone; refused save carries `err.code`). The server half (`store-proxy` v19, log mode; migration 015) was already live.
**Fix made before deploy (found by the bug-pattern review):** `quarantineOfflineSales` emptied the outbox even if the phone could not store the rejected list (full storage), which would have lost the bills. Now it returns 0 and keeps them in the outbox. Only reachable once the server refuses (enforce); not covered by a new test.
**Checks before deploy (on the final tree):** syntax ok; regression 536/0; karigar-v2 339/0; karigar-ledger-client 91/0; role-check 39/0; edge-functions 94/0; sql-kg-ledger, sql-store-history, sql-rls-auto-enable pass; backup-check and roundtrip clean (32 of 32 keys); making-basis pass; e2e on shop `77c4aefe` 23 of 23 (3.6 min). Reviews: `jewelos-security-auditor` (no confirmed blocker), `jewelos-invariant-tester` (covered, one wiring gap below), `jewelos-bug-pattern-reviewer` (one real finding, fixed). `/careful` was on.
**Verified live (`jewelos-deploy-verifier`):** all 19 public files byte-identical (SHA-256) to the staged copy; `jewelos-v30`, `APP_BUILD = 75`, `quarantineOfflineSales` and the new comment present; `/wrangler.jsonc` and `/.wrangler/` 404; `/index.html` 307 and `_headers` 404 as before. One edge only; installed phones update on their next visit.
**Not verified:** a real phone or browser click-through of the new guards; a real role-forbidden refusal (cannot happen in log mode); other Cloudflare edges.
**Open items before anyone sets `ROLE_CHECK_MODE=enforce`:** (1) `index.ts` skips the check when the stored blob has no `_v` (`undefined === 0` is false but `store_cas_write` treats it as 0): compare `(cur._v ?? 0)`. (2) No screen shows the set-aside bills, and sign-out leaves them on the phone. (3) A refused ONLINE sale keeps its stock change on screen until reload. (4) `loadFromCloud` to quarantine wiring has no test. (5) Migration 015's header still says "DRAFT, NOT APPLIED". (6) The server can still be bypassed by a stale offline bill after a day close (known edge, see `role-check.ts`).
**Rollback:** redeploy batch74: commit `972033d`, version `04eac635-76bb-4012-89fe-c932f3819a6b`, same method (`node build-cf-deploy-stage.js batch74`, then `npx wrangler deploy`).
**Dirty files in `E:\jewelos` not mine:** `checks/globals.json`, `.claude/settings.json`, untracked `TO-CLAUDE-CODE-R10..R17.md` (another session; not staged, not deployed).
→ FOR COWORK: walk owner, manager and staff on the live build (build 75); try a staff bill on a closed day (should show "That day is closed") and confirm a staff user sees no Reverse button. Then decide with Tanish whether to plan the `enforce` round (open items above).
→ FOR TANISH: nothing urgent. Say if you want me to push `main` to GitHub, or to fix the open items above.

### 2026-11-15 (two-hundred-and-thirty-sixth entry) - Claude Code (Sonnet) - `check.bat` now runs `tests/edge-functions.test.js`; 8 new edge tests drive staff and manager PUTs through the real `store-proxy/index.ts` role-check wiring (94 passed, 0 failed). Tests and `check.bat` only; nothing deployed or pushed; `ROLE_CHECK_MODE` untouched
**check.bat:** added `node tests\edge-functions.test.js` plus its `errorlevel` line after `karigar-ledger-client` (CRLF kept). I did not run `check.bat` itself (it ends on `pause`); I ran the same edge command: 94 passed, 0 failed, exit 0.
**New tests (86 to 94), all in `tests/edge-functions.test.js`:** (1) log mode, the default: violating staff edit and manager closed-day edit are written (200) and logged (`role=staff code=staff_edit`, `role=manager code=closed_day`); clean saves log nothing. (2) enforce: the same two saves get 403 `role_forbidden` with the code and message and NOTHING is written (version unchanged); clean staff save and the owner pass; an owner save does not even read the stored blob. (3) off: no check, no line. (4) unknown value (`bogus`) is treated as log with a warning; `Enforce` works (lower-cased); `enforce ` with a trailing space is NOT enforce. (5) stale `expectedVersion`: 409 conflict, check skipped. (6) fail-open: a database error reading the stored blob, a thrown error while reading it, and a brand-new shop with no stored blob all save with 200 even in enforce; the thrown one is logged `role-check failed open`. (7) fail-open when the role-check code throws, tested with a stub `role-check.ts` that throws: saves in enforce and log, error logged. (8) the REAL rules given a bill shaped to make them throw (`items: [null]` on a changed bill): enforce refuses 403 `code=malformed`; log mode writes and logs `code=malformed`.
**Read this: it differs from the usual picture of "fail open".** Only trouble OUTSIDE the rules fails open (unreadable blob, a throw in `index.ts`'s own call). A throw INSIDE `checkRoleWrite` is caught in `role-check.ts` and turned into a `malformed` violation, so under `enforce` it is a REFUSAL, by design ("never waved through"). Under today's `log` mode it is only logged. If Tanish moves to `enforce`, a malformed or hostile blob is refused, a genuinely odd real bill from an old client could be refused too, and that is the case the 14 Nov offline-bill note already warns about.
**Harness changes:** `load()` takes an optional 4th argument to swap in stub source for a relative import; the sandbox console now has `warn` (the real `index.ts` calls `console.warn`; before, that would have thrown inside the test sandbox).
**Do the tests really guard the wiring? Mutation check on a scratch copy of `index.ts` (scratch deleted):** enforce never refuses: 3 tests fail; fail-open removed (rethrow): 2 fail; owner checked too: 1 fails (after I added the owner-does-not-read assertion; before, the test passed on that mutant). Not mutated: the `off` branch and the stale-version skip.
**Not covered:** the database is faked (`store_cas_write` is a JS model), so this proves `index.ts` wiring, not SQL or real concurrency; e2e not re-run (no `js/` change); no UI. Other dirty files in the `main` checkout (`checks/globals.json`, which grew while I worked, `.claude/settings.json`, `TO-CLAUDE-CODE-R*.md`) are another session's and untouched.
→ FOR COWORK: nothing urgent. Before Tanish ever switches `ROLE_CHECK_MODE` to `enforce`, read the "Read this" paragraph above and the `malformed` case; today's two log lines from the 233rd entry are the only violations seen so far.

### 2026-11-15 (two-hundred-and-thirty-fifth entry) - Claude Code (Sonnet) - `tests/edge-functions.test.js` fixed (loads `role-check.ts`, 86 passed again); a missing `sucrase` now FAILS instead of skipping; e2e 23 of 23 on the second full run. Nothing deployed or pushed
**Fix (tests only, no production file):** the harness now reads any relative `import {...} from "./x.ts"` from disk, strips its `export`s and runs it inside its own function, so `store-proxy/index.ts` loads the REAL `role-check.ts`. Result: `node tests/edge-functions.test.js` = **86 passed, 0 failed**, same count as before the merge. It also looks for `sucrase` next to `node.exe` now (that is where it is on this machine), so no `SUCRASE_PATH` is needed here.
**Loud failure:** with no `sucrase` the file prints `FAILED: edge-functions.test.js did not run ... 0 tests ran.` to stderr and exits 1 (was `SKIPPED`, exit 0). Checked by hiding every `sucrase` path: exit 1. Header comment updated.
**Gap, not fixed:** `check.bat` does NOT call `tests/edge-functions.test.js` (it runs regression, karigar-v2, karigar-ledger-client and the two SQL tests), so the harness break went unseen there. Also no edge test sends a staff or manager PUT through the role check yet; `tests/role-check.test.mjs` covers the rules (39 passed) but not the `index.ts` wiring or the fail-open path.
**e2e (`npm run test:e2e` equivalent, E2E shop `77c4aefe`, run from `main`, credentials loaded from a file outside the repo via a scratch config, none printed):** run 1: 22 passed, 1 failed (`edit-bill-reports-newsale.spec.js:84` "clearing Old Gold to 0 never posts a phantom Day Book Sale line", hit the 30 s test timeout at 34 s); that test alone then passed in 12.4 s; run 2 (full): **23 passed, 0 failed, 4.5 min**. So: one timeout flake, not reproduced; cause not found (the shop now has 594 sales, and the failed-saves specs take about 32 s by design, so the shop is slow). The e2e run adds more `E2E-<id>` bills to the shop.
**Not run:** AST checks again, UI by hand, phone. The e2e suite runs the OLD client path as far as roles go (owner only), so it does not test the role-check client guards.
**Files:** `tests/edge-functions.test.js` and this entry only. Other dirty files in the checkout (`checks/globals.json`, `.claude/settings.json`, `TO-CLAUDE-CODE-R*.md`) are not mine and untouched.
→ FOR COWORK: nothing urgent. FYI for the release check: edge 86/0, e2e 23/23 (after one timeout flake), role-check 39/0. If Tanish wants it, the next job is to add `edge-functions.test.js` to `check.bat` and an edge test for staff and manager PUTs.

### 2026-11-15 (two-hundred-and-thirty-fourth entry) - Claude Code (Sonnet) - `claude/r29-role-check` MERGED into local `main` (fast-forward, `main` = `fc0b945`). Nothing deployed, pushed or migrated; `ROLE_CHECK_MODE` untouched
**Merged:** the whole branch (a straight descendant of `main`, so no merge commit): `role-check.ts`, `store-proxy/index.ts`, migration `015`, `docs/ROLE-CHECK-DESIGN.md`, and the rest of the branch: client guards in `js/01-sync-core.js` and `js/02-ui-inactivity-modals.js`, `tests/regression.test.js`, `tests/role-check.test.mjs`, `tests/sql-rls-auto-enable.test.mjs`, HANDOFF, and an empty `supabase/.temp/cli-latest`. The client change is NOT live (live is batch74); it goes out only with the next deploy.
**Tests run on the branch before the merge (same tree as `main` now):** syntax of all `js/*.js` ok; `regression` 536 passed / 0 failed; `karigar-v2` 339 / 0; `karigar-ledger-client` 91 / 0; `role-check.test.mjs` 39 / 0 (1131 replay flows, 2543 fuzz ops); `sql-kg-ledger`, `sql-store-history`, `sql-rls-auto-enable` all passed (they print "all passed", not counts). `backup-check` and `roundtrip` clean (32 of 32 shop-data keys). `making-basis` all passed.
**Problem found:** `tests/edge-functions.test.js` now CRASHES (`HARNESS CRASH ... store-proxy/index.ts:36 import { checkRoleWrite } from "./role-check.ts"`, "Cannot use import statement outside a module"). On the old `main` it ran 86 passed / 0 failed (with sucrase). The harness only strips the `jsr:` import and cannot load a relative import, so that suite runs 0 tests on `main` now and the server tests for `index.ts` are not exercised. Not fixed (not asked); it is a test-harness fix, not a production bug. Without `sucrase` the suite prints SKIPPED instead of failing, which hides this.
**Not run:** the 5 AST scripts (`scope`, `handlers`, `ids`, `css`, `loadorder`) need `acorn`, not installed here; I ran them from a scratch copy and they printed their usual lists, but I did not compare against the previous build's output. `npm run test:e2e` not run (the branch changes sale and invoice client code; run it before the next deploy). No UI click-through.
**Dirty files in the `main` checkout, not mine, left alone:** `checks/globals.json` (adds 3 globals), `.claude/settings.json`, untracked `TO-CLAUDE-CODE-R10..R17.md`. The merge did not touch them.
→ FOR COWORK: tell Tanish the branch is on local `main` but not pushed or deployed, and that `edge-functions.test.js` needs a harness fix (relative import) before the next release check. Any push or deploy needs Tanish's word.

### 2026-11-15 (two-hundred-and-thirty-third entry) - Claude Code (Sonnet) - role-check LOG pass on e2e shop `77c4aefe` against live `store-proxy` v19 (`ROLE_CHECK_MODE` log, untouched); no repo file changed
**Method:** scripted requests (not the browser): owner login, `add-staff` x2 (temp manager and staff), then `PUT /store-proxy` as each role, reading the live blob first and sending `expectedVersion` = its `_v`. Credentials stayed in the session scratchpad; none printed or committed. Only shop `77c4aefe` was touched. Tanish approved this one-off use.
**Cases (every save returned 200; none refused, as log mode should):** 1 staff normal sale: no line. 2 staff part-payment on old bill INV-593: no line. 3 manager normal sale: no line. 4 manager void with reason: no line. 5 staff edit on a closed day (INV-5488, 14 Nov closed first by the owner): `role=staff code=staff_edit user=usr_mwhidaxe744s`, 07:25:14 UTC. 6 manager edit with reason on the same closed day: `role=manager code=closed_day user=usr_mwhidahj4715`, 07:25:15 UTC.
**Log lines in the window (`function_logs`, 07:25:03 to 07:25:17 UTC): exactly those two.** For case 5 the code is `staff_edit` (staff may not change any saved bill), not `closed_day`.
**Left in the shop (tagged `E2E rolecheck <id>`):** one staff bill, voided number `INV-5490` (nextInvNo now 5491, 594 sales), a 100 rupee Cash payment on INV-593, 1 `auditLog` void entry. **Restored:** the 14 Nov close removed (`closes` empty again), INV-5488 restored exactly. Both temp users removed.
**Not verified:** scripted blobs shaped like the app's, not the app UI; Day Book totals after the 100 rupee payment not checked.
→ FOR COWORK: read `store-proxy` `function_logs` for 15 Nov 07:25 UTC: expect exactly two `role-check log` lines (staff `staff_edit`, manager `closed_day`).

### 2026-11-14 (two-hundred-and-thirty-second entry) - Claude Code - Tanish approved with conditions: migration 015 APPLIED; `store-proxy` v19 DEPLOYED in LOG mode (never enforces). Policy: staff cannot reverse payments; no new bill after day close for staff or manager

- DONE 1: migration 015 applied on its own (`revoke_rls_auto_enable_execute`, 3 REVOKEs; revert GRANT is in the file header). Before applying (under `/careful`): no code, view, rule, trigger or function body calls `rls_auto_enable()`; the only user is event trigger `ensure_rls` (read-only catalog queries). Verified live after: ACL is `{postgres, service_role}` only, anon and authenticated cannot execute it, `ensure_rls` still enabled (`O`). `get_advisors` (security) re-run: only the 20 intended "RLS enabled, no policies" INFO notes; the SECURITY DEFINER warning is gone. NOT verified live: that a new table still gets RLS (proved in PGlite only; a throwaway table on the live project was deliberately not made).
- DONE 2: R29 shadow deploy. v18 saved first at `E:\jewelos\backup\store-proxy-v18.ts` (copied from `main`; structure matched the live v18, byte-equality not proven). `store-proxy` v19 deployed through the Supabase tool (index.ts + role-check.ts, `verify_jwt` true as before) at 16:17 UTC. `ROLE_CHECK_MODE` is NOT set, so it defaults to `log`: it logs `[store-proxy] role-check log role=.. code=.. user=..` and never blocks. Never set `enforce` without a new yes from Tanish (env change; unsetting it or setting `log` is the instant rollback; full rollback = redeploy the v18 file).
- Smoke: v19 booted in 28 ms, no errors in the function logs, live traffic continued with 200s; an unauthenticated request returns the normal 401 `unauthenticated`. NOT verified: a real manager/staff PUT through v19 (no test login), so the first log lines are the real evidence.
- Gate before deploy (Tanish's condition): zero false refusals. `node tests/role-check.test.mjs`: 39 passed, 0 failed; 4 replay flows through the real client functions, 1,292 flow runs; fuzz 500 random legitimate manager/staff sequences, 2,543 operations (sales, payments, mark-paid, edits, refunds, voids, day close, owner reopen), 0 refusals. Regression 536/0, karigar-v2 339/0, ledger client 91/0, sql-kg-ledger and sql-store-history pass, sql-rls-auto-enable 11 ok, backup-check and roundtrip PASS.
- Policy (Tanish): staff cannot reverse payments: server refuses (`staff_reversal`), client hides the button and `reverseSalePayment` refuses. No new bill on a closed day for staff or manager (owner reopens the day): server rule ON (`closed_day`), client `recordSale` refuses with "That day is closed. Ask the owner to reopen it". CLIENT PART IS ON THE BRANCH ONLY, NOT DEPLOYED (batch75). Until batch75 ships, batch74 phones still show the reverse button and allow a sale after close, so in log mode the server will LOG `staff_reversal` / `closed_day` for those: expected, not a bug. Known edge: an offline bill made before the close and synced after it is refused by the server; the phone sets it aside (quarantine) and the owner must reopen the day.
- Branch `claude/r29-role-check` (`7d4eec3`) is NOT merged into `main`: live `store-proxy` now differs from `main`'s file. Merge when Tanish says go (batch75 would carry the client guards).
- Not committed: `TO-CLAUDE-CODE-R29.md`.
-> FOR COWORK: (1) re-run `get_advisors` (I did: 20 INFO only) and confirm; (2) watch the `store-proxy` function logs for `role-check log` lines for a few days and report every `code=` with role and count: any line from a batch74 phone that is NOT `closed_day` or `staff_reversal` is a possible false positive to send me; (3) do not change `ROLE_CHECK_MODE`.
-> FOR TANISH: nothing urgent. Later: say go to merge the branch and cut batch75 (client guards), and a separate yes before any `enforce`.

### 2026-11-14 (two-hundred-and-thirty-first entry) - Claude Code - DRAFT migration 015 (revoke EXECUTE on `rls_auto_enable()`) on `claude/r29-role-check`. NOTHING APPLIED; no live write

- Cowork's advisor note: `public.rls_auto_enable()` (SECURITY DEFINER) is callable by anon and authenticated over the API. Tanish said draft the migration and its check, apply nothing.
- Read-only catalog queries on the live project (no data read, no write): the function RETURNS event_trigger, owner postgres, used only by event trigger `ensure_rls` (ddl_command_end; CREATE TABLE / CREATE TABLE AS / SELECT INTO), not part of an extension. Grants are `{=X/postgres, postgres, anon, authenticated, service_role}`: `=X` is PUBLIC, so revoking from anon and authenticated alone would change nothing; PUBLIC must be revoked as well.
- Files: `supabase/migrations/015_revoke_rls_auto_enable_execute.sql` (3 REVOKEs: public, anon, authenticated; idempotent; rollback is one GRANT, in the file header) and `tests/sql-rls-auto-enable.test.mjs` (PGlite, uses the exact live function body and trigger). 10 checks, all ok: before 015 anon/authenticated/a plain role can execute it; after 015 none can, service_role and postgres keep EXECUTE, a new public table STILL gets RLS enabled (also when created by an ordinary role), a direct call as anon is refused, running 015 twice changes nothing.
- Not verified: Supabase's own platform behaviour on the live project after the revoke (the test proves Postgres semantics; the live project has not been touched), and the advisor warning actually clearing. Apply only with Tanish's go, after `/careful`; then re-run the advisor and create a throwaway table check on a branch or test project, not a customer shop.
-> FOR COWORK: nothing until Tanish says go; after applying, re-run get_advisors to confirm the warning is gone.
-> FOR TANISH: approve applying migration 015 with the R29 shadow deploy: yes/no.

### 2026-11-14 (two-hundred-and-thirtieth entry) - Claude Code - TO-CLAUDE-CODE-R29: server-side role check, code + tests on branch `claude/r29-role-check` (off `main` batch74). NOT merged, pushed, deployed, migrated; `store-proxy` v18 still live; no key rotated; no live shop touched

- DONE (a): `supabase/functions/store-proxy/role-check.ts` (pure, no Deno), wired into the `store-proxy` PUT branch in `index.ts`. Manager/staff only; owner never read or checked; skipped when `_v` differs (CAS answers 409); fails OPEN on any read error; a crash inside the check REFUSES (found by the audit). `ROLE_CHECK_MODE` = `off` / `log` (default if unset or mistyped) / `enforce` (403 `role_forbidden`). Costs one extra row read per manager/staff save. Rules, gaps and the phase-2 profit-hiding design (failure cases) are in `docs/ROLE-CHECK-DESIGN.md`.
- Rules NOT built as written: (1) a void in this app is a removal (bill out of `S.sales`, number in `voidedInvNos`, audit note `| reason: x`), not a status change, so "managers cannot delete" became "removal only as a recorded void with a reason, day open"; (2) "new bill not on a closed day" is OFF (`BLOCK_NEW_SALE_ON_CLOSED_DAY=false`): the client allows it (a sale after the 8 pm close, an offline bill synced next day) and refusing it would stop staff selling; (3) old-bill part-payments: the client appends to `extraPayments` and `paymentHistory` (never edits money fields), so the rule is append-only plus `payStatus`/`paidAt`. Client gap found, not fixed: payment REVERSAL is open to staff (no role check in `reverseSalePayment`).
- Client changes: a 403 now carries `err.code`; if the offline-bill replay save is refused with `role_forbidden`, those bills move to `jewelos_sale_outbox_rejected::<shop>` on the phone, the outbox is emptied and cloud data reloaded (`quarantineOfflineSales`), instead of replaying and failing on every load. The server message already shows as a toast and nothing retries.
- Tests (`node tests/role-check.test.mjs`, Node, no live shop, no `77c4aefe`): 38 passed, 0 failed. 31 table-driven rule cases (pass + fail per rule and role, owner always passes, 8 of them are audit bypasses), 4 replay flows through the REAL client functions against a mock store-proxy (staff/manager/owner sale, staff part-payment and reversal, manager mark-paid, edit, refund, void, close day; owner reopen), 1,250 flow runs in total, FUZZ 500 random legitimate manager/staff sequences = 2,492 operations (1,275 sales, 251 payments, 116 mark-paid, 100 edits, 131 refunds, 120 voids) with 0 refusals, the client 403 path, the offline quarantine. The fuzz caught one false refusal in my own new rule (manager edit recomputes paid status); fixed. Other suites unchanged: regression 535/0, karigar-v2 339/0, ledger client 91/0, backup-check and roundtrip PASS, scope as before. NOT run: e2e, SQL suites, the real Deno runtime (tested on Node 26 type stripping), `get_advisors`/RLS review.
- Reviews: bug-pattern reviewer (quarantine would also have fired on 403 `invalid_tenant`/readonly and could have stranded a real bill: fixed, only `role_forbidden` quarantines). jewelos-security-auditor found 6 bypasses (crash switches check off, `__proto__` id, discount-cap dodges, fake migration value, gaps on existing records, mode typo): all fixed except the "still open" list in the design doc (staff `dayBook.entries`, repeated 19% shrinks, manager rewriting a close's figures, part-payment dated on a closed day, `lockedRate` backfill value, payment reversal). Not run: jewelos-invariant-tester.
- Backup: `E:\jewelos\backup\store-proxy-v18.ts` saved from `main` (the local copy matched the live v18 fetched read-only in structure; byte-equality not proven). Untracked.
- Not committed: `TO-CLAUDE-CODE-R29.md`.
-> FOR COWORK: nothing to deploy yet. Optionally review `docs/ROLE-CHECK-DESIGN.md` and run `get_advisors` on the project (read-only) before shadow deploy.
-> FOR TANISH: approve shadow deploy (`ROLE_CHECK_MODE=log`, needs a `store-proxy` deploy and the permission for it): yes/no. Also decide: may staff reverse payments, and may a bill be added after the day is closed.

### 2026-11-14 (two-hundred-and-twenty-ninth entry) - Claude Code - batch74 DEPLOYED and verified live

- Tanish allowed the deploy; `npx wrangler deploy` ran. Version ID `04eac635-76bb-4012-89fe-c932f3819a6b`, `main` at `ee6f040` (code at `c7c4f10`). Supersedes the 228th entry's "not deployed".
- `jewelos-deploy-verifier` on the live origin: 18 of 20 staged files byte-match by SHA-256 (all js, sw.js, manifest, icons, CHANGELOG); `index.html` at `/` matches (the `/index.html` path gives a 307, normal); `_headers` is 404 by design and its headers are applied. `sw.js` CACHE `jewelos-v29`, `APP_BUILD = 74`, `inv-actions-row` and `viewport-fit=cover` present.
- Not verified: other Cloudflare edges, installed phones still on the v28 service worker, any browser or phone click-through, role-gate behaviour on live (all gates are client-side only).
- Rollback: batch73 commit `37659bb` (version `5c8eddff-bdb5-47b7-bbc6-8c7065e21f6b`), same method. No migration, no real-shop login, `kgLedgerOn` untouched.
-> FOR COWORK: walk owner, manager and staff on the live build; record one sale to re-check the "Other (g)" invoice line; plan the server-side role-enforcement round.
-> FOR TANISH: nothing urgent. Phone check on shop `3720af09` still open.

### Archived (R35, 20 Nov 2026)

Entries older than the newest 15 (the 228th and older, back to 5 Nov) moved verbatim to `docs/handoff-archive/HANDOFF-LOG-through-2026-11-14.md`.

### Older entries

Older LOG entries are archived verbatim in `docs/handoff-archive/HANDOFF-LOG-through-2026-11-05.md` (entries up to the 148th; the second trim is at the end of that file). Search there when an entry is referenced by number (e.g. "73rd entry").

## Carried forward from the 3 Oct condensation (NOT re-verified since; check before relying on any line)

- The 2 items in WAITING ON TANISH → Open (RESEND_API_KEY/domain, Karigar cost).
- The 4 items this audit added to WAITING ON TANISH that were previously only buried in
  LOG entries (Hinglish copy decision, phone test of the redesign, call shop `3720af09`,
  `jewelos-health`/`jewelos-client-queries` stale-SQL cleanup).
- The Netlify badge is still live and visible — nothing in this file's history actually
  hides it, despite one closed-item note claiming otherwise (now corrected above).
- `_unconfirmedSaveIds`'s cross-call misattribution risk — flagged twice, fixed never,
  standing limitation in production code today (unless resolved outside this file).
- The save-lock rework (`save-lock-wip` branch) — designed-but-shelved, no current ETA.
- Whether `jewelos-batch47-DEPLOY.zip` was actually dragged into Netlify — Cowork cleared
  it, nobody in this file confirms the deploy happened.
- Whether removing the 3 Oct mobile-bottom-nav 64px padding re-exposed the original
  Netlify-badge/bottom-nav tap-target overlap it had been added to cover.
- `.btn-dark`'s 2 un-mockuped call sites, and 2 ad-hoc non-token color families in
  `02-ui-inactivity-modals.js` — both explicitly flagged as "say so if you want this
  changed," never answered.

---

*Trimmed 22 Oct 2026 (67th entry) from a 5,667-line history. Earlier condensation: 3 Oct 2026, 84 entries to ~2,600 lines. Entries 1st–59th are in `git log -p -- HANDOFF.md` and in `jewelos-brain/HANDOFF-ARCHIVE-2026-10-22.md` (full pre-trim copy). Nothing was deleted from the repo history.*
