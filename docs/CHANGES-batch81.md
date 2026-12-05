# batch81 - faster saves, phone header

Built from main at 298664b plus the build bump only.

- Saves are sent compressed once the server says it can read them (store-proxy v20). Edit Bill ignores a second tap while saving.
- A long shop name stays within two lines in the phone header.
- `APP_BUILD` 81, `sw.js` cache `jewelos-v36`. No migration. `ROLE_CHECK_MODE` untouched.
- Rollback: website batch80 (Version ID `a1b90d2c-ea19-46ae-acd9-f0c9d472b112`). store-proxy v19 source is in `.tmp/store-proxy-v19-rollback/` on Tanish's PC (also commit `7d4eec3` for role-check.ts).
