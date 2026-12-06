# Password reset email: what is built, what only Tanish can do

Written 6 Dec 2026. Names only, never secret values.

## What already exists (no code gap)

- JewelOS does its own login (`auth-gateway` function). It does **not** use Supabase Auth.
  So there is no Supabase "email template", no "redirect URL" and no Supabase SMTP setting to touch.
- "Forgot password?" on the login screen asks for the email, sends a 6-digit code, then asks for
  the code and a new password. Code lives 15 minutes, 3 requests per email per hour, 5 wrong guesses burn the code.
- The email goes out through **Resend** (email delivery service). It is sent only if the secret
  `RESEND_API_KEY` is set. If it is not set, the app says "Password reset is unavailable right now".
  That is the safe, deliberate behaviour today.

## Why it is still switched off

Two secrets are not set in Supabase, and the sending domain is not verified. Nothing is broken in code.

## Steps for Tanish (about 30 minutes, then wait for DNS)

1. **Own a domain.** Planned name was `jewelos.co` (was unregistered as of Oct). Buy it at any registrar.
   A Gmail address cannot send mail for you; a domain is required.
2. **Resend account** (resend.com, free plan is enough to start; check their pricing page for current limits).
   Dashboard, Domains, Add Domain, enter the domain.
3. **Add the DNS records** Resend shows (a few TXT and MX lines) at your registrar's DNS page. Click Verify in Resend.
   This can take from minutes to a few hours.
4. **Create an API key** in Resend (API Keys, permission "Sending access", limited to that domain).
   Copy it once. Do not paste it in chat, HANDOFF or any file.
5. **Set two secrets** in the Supabase dashboard, project `uluzuwomwqsqxtejgzmf`,
   Edge Functions, Secrets (or `supabase secrets set` in Claude Code on the PC):
   - `RESEND_API_KEY` = the key from step 4
   - `RESEND_FROM_EMAIL` = an address on your domain, for example `noreply@<your-domain>`
   Setting secrets is a config change on the live backend, so say "go" in Claude Code before anyone does it.
6. **Test with your own email on the e2e test shop `77c4aefe` or a throwaway signup**, never a customer shop:
   Forgot password, enter email, check inbox (and spam), enter code, set a new password, sign in.
7. **Check the pipeline** in the app: Settings, About, Run Cloud Diagnostics. It shows whether the key is set
   and whether the sender is still Resend's test address (`onboarding@resend.dev`). The test address only
   delivers to the Resend account owner's own inbox, so real jewellers would get nothing.

## If the email lands in spam

Resend's Domains page shows SPF and DKIM as Verified. If either is not, fix the DNS record. Add a DMARC TXT record later.

## Not verified (cloud thread has no live access)

Whether the two secrets are set right now, whether the domain is bought, and a real inbox delivery.
