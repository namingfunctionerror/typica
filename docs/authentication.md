# Accounts and sign-in

Typica supports username/email and password sign-in, email verification, password recovery, guest sessions, Google, and Apple. The same-origin API stores only SHA-256 hashes of random session cookies and one-time email tokens. Passwords use a fresh salt with scrypt (`N=32768`, `r=8`, `p=3`). Cookies are HttpOnly and expire after 30 days. Guest sessions renew when the browser bootstraps practice; account sessions require sign-in again after expiry.

New password accounts begin in a restricted, unverified session. They can view their account and request another verification email, but practice remains under the independent guest cookie until email ownership is proved. Signing out of a pending registration preserves that guest cookie and its history. Verification requires the one-time email token and a signed-in session for the same account; opening a link never performs verification by itself. This prevents a person who preregisters someone else's address from activating an attacker-chosen password merely by having the mailbox owner click an email. A mailbox owner who does not know the registration password can recover the account using the password-reset flow instead.

Verification rotates all sessions, marks the address verified, and transfers the current browser's saved guest history into the account. Signing in to an already verified account also merges guest history. In-progress guest timed tests are closed during a merge. Signing out of a verified account revokes the current server session and starts a separate guest session on the next page. It does not delete account history or revoke other devices; the account settings provide an explicit action to revoke other sessions while keeping the current one.

Each durable practice write carries its original profile ID. The API rejects writes whose expected profile does not match the cookie owner. Guest/account merges serialize with in-flight writes; profile redirects allow an already-authorized request to finish under the merged account. The UI flushes guest writes before sign-in, preserves another account's unsent writes in local storage, and reloads other tabs when the owner changes. Sign-out remains available when a saved write is permanently rejected.

## Email verification and recovery

Verification tokens expire after 24 hours; reset tokens expire after 30 minutes. Both are single use and stored only as SHA-256 hashes. The server rate-limits requests and suppresses repeat emails of the same kind for 60 seconds without invalidating a still-valid link. An accepted resend after that window replaces the previous token.

Email links use a localized account URL and a fragment, for example `/en/account/?action=reset#token=...`. The fragment is not sent in HTTP requests. The frontend removes it before analytics starts and requires an explicit form action to POST it to the API. Raw tokens are never returned by an API, printed in logs, embedded in a query string, or exposed by a public mail endpoint.

Password reset accepts email or username and returns the same generic response for an existing or unknown account. Email delivery is dispatched after that response so provider latency cannot reveal whether an account exists. The queue is bounded to four concurrent deliveries and 100 pending jobs, and duplicate jobs for a user/purpose are combined. It is an in-memory, best-effort queue: a process restart or delivery failure requires another reset request. Registration and authenticated verification resend await delivery. If initial registration delivery fails after the account commits, the response still returns its pending session with `verificationDeliveryFailed: true`, so the person can retry without getting stuck in an apparently anonymous screen.

Consuming a reset token atomically changes the password, verifies the email, invalidates every previous action token and session for that user, and sends a best-effort password-change notification. It never automatically signs the browser in, and it does not sign out an unrelated account currently open in the browser. A password reset racing an ordinary login cannot mint a session from the revoked password.

Development and tests always write emails to a private local outbox (`AUTH_MAIL_DIR`, default `tmpdir()/typica-auth-mail`), even if production credentials are present. Its directory is mode `0700` and message files are `0600`. There is no HTTP access to these files. Production requires a configured mail provider and sender; see [production deployment](./production.md). No real messages are sent by the automated tests.

## Production configuration

Run migrations through `008_account_recovery.sql` before starting the API. Existing guests continue working without a migration of their cookies. Existing password users retain their history and receive generated unique usernames, but must verify their email; the migration does not invent verification evidence. Existing OAuth users keep their verified status because their provider tokens already proved ownership. Use a persistent PostgreSQL database, `NODE_ENV=production`, `WEB_ORIGIN=https://typica.run`, and `COOKIE_SECURE=true`. The final domain must be live with HTTPS before provider callbacks work.

The account screen offers only providers for which all required variables are configured. These are server-only secrets; never prefix them with a frontend environment variable name or put them in frontend source.

### Google

Create a **Web application** OAuth client in Google Cloud and configure its consent screen. Set:

```dotenv
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-server-client-secret
```

Register the exact authorized redirect URI:

```text
https://typica.run/api/auth/google/callback
```

For local development, register the exact origin used by `WEB_ORIGIN`, for example `http://127.0.0.1:4200/api/auth/google/callback`. The local frontend proxy must forward `/api` to the API. Google uses authorization code flow with PKCE, state, and nonce; server verification checks the signature, issuer, audience, authorized party, expiry, issue time, verified email, and nonce. Provider tokens are not persisted.

Google reference: [OpenID Connect server flow](https://developers.google.com/identity/openid-connect/openid-connect).

### Apple

Enable Sign in with Apple on your Apple developer App ID, create an associated Services ID for the website, register and verify the web domain, and create a Sign in with Apple private key. Set:

```dotenv
APPLE_CLIENT_ID=your.website.services-id
APPLE_TEAM_ID=your-apple-team-id
APPLE_KEY_ID=your-sign-in-key-id
APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

The private key accepts actual newlines or literal `\n` sequences. A short-lived ES256 client-secret JWT is generated from the key for each authorization attempt; no manually expiring six-month client-secret value is needed.

Register the exact return URL:

```text
https://typica.run/api/auth/apple/callback
```

Apple is available only with HTTPS and secure cookies. Its callback is a cross-site `application/x-www-form-urlencoded` POST. That one route has a narrow exception to the JSON/origin write gate and still requires a 10-minute, one-use state bound to an HttpOnly `SameSite=None; Secure` browser cookie. Identity token verification uses Apple's public keys, issuer, audience, verified email, nonce, and expiry. The raw `user` form field is ignored; identity comes from the verified token.

Apple reference: [Authenticating users with Sign in with Apple](https://developer.apple.com/documentation/signinwithapple/authenticating-users-with-sign-in-with-apple).

## Account rules and provider identity

- Usernames are case-insensitive and stored lowercase: 3–40 ASCII letters, digits, or underscores, beginning with a letter or digit. Usernames are unique and distinct from the display name. Account settings can update either field after email verification.
- New and reset passwords require 12–128 characters, at least one ASCII digit, and at least one non-letter/non-number/non-whitespace character. Existing passwords remain valid for login even if they predate the new policy. Login accepts email or username and uses the same failure response for an unknown account and a wrong password.
- Login, registration, recovery, and account actions are throttled in PostgreSQL: 30 attempts per source IP per 15 minutes; account-specific actions also allow 10 per normalized identifier per 15 minutes. Configure reverse-proxy trust so the API reads the actual client IP without trusting arbitrary forwarded headers.
- Modifying requests require an allowed origin and JSON content type, except the protected Apple callback. OAuth callbacks never display provider error details or tokens.
- Provider identities are keyed by provider and subject. The service does not silently link a new provider to an already verified account with the same email; use the existing sign-in method. Authenticated linking remains outside this release.
- A verified provider identity can recover an unverified password preregistration for the same email, but only after clearing its old password, action tokens, and pending sessions. This removes the preregistering person's credentials. Their separate guest history is not transferred to the mailbox owner's account.
- Email address changes and account deletion are outside this release. Password recovery also permits the verified mailbox owner of a provider-only account to set a password.
- Actual Google/Apple sign-in needs credentials, provider-side domain/callback configuration, and a live HTTPS domain. Automated tests use signed test tokens and cover callback validation, replay protection, recovery of unverified preregistrations, guest merges, cookie revocation, and owner isolation; they do not substitute for a live provider smoke test.

## Endpoints

| Method | Path                         | Purpose                                                                          |
| ------ | ---------------------------- | -------------------------------------------------------------------------------- |
| `GET`  | `/api/auth/session`          | Current account/guest profile and configured providers                           |
| `POST` | `/api/auth/register`         | `{ email, username, password, displayName, locale? }`; returns a pending session |
| `POST` | `/api/auth/login`            | `{ identifier, password }`; identifier is email or username                      |
| `POST` | `/api/auth/logout`           | Revoke current account session (`{}`)                                            |
| `POST` | `/api/auth/email/resend`     | Request another verification email (`{ locale? }`)                               |
| `POST` | `/api/auth/email/verify`     | Consume verification link for the signed-in account (`{ token }`)                |
| `POST` | `/api/auth/password/request` | Generic recovery request (`{ identifier, locale? }`)                             |
| `POST` | `/api/auth/password/reset`   | Consume reset link; revoke all target sessions (`{ token, password }`)           |
| `POST` | `/api/auth/profile`          | Update verified account name and username (`{ displayName, username }`)          |
| `POST` | `/api/auth/sessions/revoke`  | Revoke other sessions, keeping the current one (`{}`)                            |
| `POST` | `/api/auth/google/start`     | Create browser-bound state; returns provider URL (`{}`)                          |
| `POST` | `/api/auth/apple/start`      | Create browser-bound state; returns provider URL (`{}`)                          |
| `GET`  | `/api/auth/google/callback`  | Google authorization callback                                                    |
| `POST` | `/api/auth/apple/callback`   | Apple form POST callback                                                         |
| `POST` | `/api/guest`                 | Resume/create guest, or return the signed-in profile (`{}`)                      |
