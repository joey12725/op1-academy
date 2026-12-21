# Hosting OP1 Academy on Vercel

The local Node server stays on loopback. Vercel builds the same client with `VITE_ACADEMY_HOSTED=1` and serves a separate Node function in `api/[route].js`. Keep the default Vite output directory and use the build command in `vercel.json`.

## Production setup

1. Import the repository as a Vercel project or run `vercel link`. Deploy once to establish the production domain. Guest practice works before sign-in is configured.
2. Create a **private** Vercel Blob store. From the linked project you can use `vercel blob create-store academy-accounts --access private --region iad1 --yes --environment production`. Confirm the production environment has `BLOB_READ_WRITE_TOKEN`. Keep previews and development separate.
3. In [Google Auth Platform](https://console.cloud.google.com/auth/clients), configure the audience, branding, support contact and an OAuth client of type **Web application**. For a site at `https://op1-academy.vercel.app`, the exact authorized redirect URI is `https://op1-academy.vercel.app/api/google-callback`. Substitute the actual production host. Use the site home page and `/privacy.html` for the app information. The server requests only `openid email`. If the app is in testing, add the Google accounts that need access.
4. Set the following variables for **Production** only. Use Vercel's sensitive variable option for secrets. Never prefix these names with `VITE_`.

| Variable | Value |
| --- | --- |
| `ACADEMY_ORIGIN` | Exact production origin, including HTTPS, without a trailing slash |
| `ACADEMY_SECRET` | A new, random 32-byte secret encoded as 64 hex characters. Generate once with `openssl rand -hex 32` |
| `GOOGLE_CLIENT_ID` | Google web client ID |
| `GOOGLE_CLIENT_SECRET` | Google web client secret |
| `BLOB_READ_WRITE_TOKEN` | Connected private Blob store credential |

5. Keep a recovery copy of `ACADEMY_SECRET` in a password manager. It derives account paths, storage encryption keys and session keys. Replacing it without a migration makes existing accounts and provider credentials inaccessible. Never commit values or paste them into logs.
6. Deploy to production again with `vercel deploy --prod`. Open the canonical origin and check **Sign in → Create account with Google**. Complete sign-in, change a practice setting and wait for **Saved to account**. Check the saved state in a separate browser and sign out. Verify the live connection before inviting other people.

## Accounts and transfers

Academy stores each profile and provider configuration separately as authenticated encrypted records in private Blob storage. A seven-day session uses a Secure, HttpOnly cookie with a revocable server record. Signing out revokes that session. Signing into the same account in a different browser loads the latest saved profile at startup. Conflicting writes pause sync and offer a choice of copies. Export first to keep both versions.

To move from a local install, open **Settings → Teacher → Transfer progress and chats** and export a JSON file. Sign in on the hosted site, then import that file from the same place. Confirming the import replaces the account profile. Enter OpenAI and ElevenLabs credentials separately. The teacher uses the official OpenAI endpoint on the hosted site. ChatGPT plan sign-in, custom provider endpoints and the optional original OS emulator remain local features.

Keep recording and project backups separately in **My takes**. Device selections, reference media, sampler clips, arrangement audio and virtual Tape stay local. Account storage is limited to 3.8 MB per profile. The hosted app retains up to 100 recent messages per thread. Use short excerpts for provider requests within Vercel function limits. Long radio streams may need retuning.

## Checks

Run `npm test`, then `VITE_ACADEMY_HOSTED=1 npm run build` and `node scripts/check-hosted.mjs` with Playwright Chromium installed. The browser check uses simulated Google sessions and in-memory private storage. It does not call providers. Run `npm run build` again before using the local server.

See [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect), [private Vercel Blob storage](https://vercel.com/docs/vercel-blob/private-storage) and the [Vercel Blob SDK](https://vercel.com/docs/vercel-blob/using-blob-sdk).
