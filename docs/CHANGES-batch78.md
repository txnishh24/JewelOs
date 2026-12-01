# batch78 - retire the leaked Supabase service-role key (plan step 3)

Built 1 Dec 2026 on branch `claude/project-thread-hwrco6`. NOT deployed. Follows `docs/SERVICE-KEY-RETIREMENT-PLAN.md` sections 4 and 4b.

## What changed

- **Edge Functions** (`store-proxy`, `auth-gateway`, `razorpay-webhook`): read the server key from `SUPABASE_SECRET_KEYS["default"]` (must start `sb_secret_`). If that variable is missing, is not JSON, or has no `default` secret key, they fall back to the legacy `SUPABASE_SERVICE_ROLE_KEY`, so the function always boots. Each function logs once at boot which source it used (`[store-proxy] service key source: ...`), never the value. Function secret `FORCE_LEGACY_SERVICE_KEY=1` switches back to the legacy key with no redeploy.
- **`supabase/config.toml`** (new, config only): `verify_jwt = false` for all three functions. The platform JWT gate only understands legacy keys; JewelOS never relied on it (every route checks its own session token, password or Razorpay signature).
- **No `apikey` allowlist gate.** Plan 4b items 1, 2 and 6: publishable keys are public, a gate can fail closed, and a bare 401 wipes a device. Dropped on purpose.
- **Client**: `SB_KEY` is now the `default` publishable key (public by design). `Authorization: Bearer` removed from `SB_HEADERS` and the three hand-built header sets (`js/04-orders-detail.js` auth-gateway call, `js/08-girvi-viewmode.js` two diagnostics). `APP_BUILD` 78, `sw.js` cache `jewelos-v33`.
- **Safety net for a reason-less 401** (bug-pattern review finding 1): `js/01-sync-core.js` load and save paths now treat a 401 without `reason` as `expired` (password prompt, bills kept), never as `revoked` (device wipe). Every store-proxy 401 already carries a reason; a reason-less one can only be the platform's own "Invalid JWT" (e.g. a function deployed with `verify_jwt = true`). The regression test that expected a wipe for a reason-less 401 now expects the prompt; the `revoked` wipe test is unchanged. Karigar ledger already did this.
- **Backup tool**: `tools/backup-store.js` sends a `sb_secret_` key in `apikey` only (legacy JWT still gets both headers); `docs/BACKUP-SETUP.md` says to use the new secret key.
- **Tests**: `tests/edge-functions.test.js` +21 (7 key cases x 3 functions): new key used, fallback on missing / bad JSON / no default / non-secret value, force switch, one boot log line, value never logged. 115 passed, 0 failed.

## Deploy order (each step needs Tanish's word)

1. Functions first, with `verify_jwt = false`. **Deploy `store-proxy` with `role-check.ts` from commit `c1a9d7e`** (what live v19 runs), not main's R36 version, which is on hold. Then `list_edge_functions` must show `verify_jwt: false` on all three, and the logs must show `service key source: SUPABASE_SECRET_KEYS.default`.
2. Only then this client build to the Cloudflare worker. **Never deploy batch78's client while the functions still have `verify_jwt = true`**: every request would be refused with a 401 that has no `reason`, which the app reads as "account removed" and signs the device out, losing unsaved bills.

## Rollback

- Functions, key only: set function secret `FORCE_LEGACY_SERVICE_KEY=1` (no redeploy). Works only while the legacy `service_role` key is still active.
- Functions, code: redeploy live v19 / v13 / v4 source, but keep `verify_jwt = false` once any batch78 client is live (plan 4b item 3). Snapshot live sources before step 1.
- Client: `npx wrangler rollback a51b34a1-f2fb-4187-b5e7-f75dbe0c2fd4` (batch77). Safe: batch77 sends the legacy anon key, which the functions still accept with `verify_jwt = false`, until the legacy keys are deactivated.

## Not verified

- That `jsr:@supabase/supabase-js@2` accepts the `sb_secret_` key at runtime (Supabase docs say `createClient` does; not run against the real project).
- Whether `SUPABASE_SECRET_KEYS` exists in this project (Tanish's step 1).
- e2e not run (needs the test env file and deployed functions). Nothing tried on a phone.
- `regression` and `karigar-v2` fail 2 and 1 tests under UTC in the cloud container; both pass in full under `TZ=Asia/Kolkata` (586/0, 344/0), same as main.
