# Zoya Auth API

This TanStack Start and Solid 2 package is the central Zoya account API. It
runs on Cloudflare Workers and stores data in D1. Users sign in with an
eight-character one-time email code. The API stores only code hashes and Zoya
session-token hashes.

## Local development

The repository contains encrypted `.env.dev` and `.env.production` files. The
private keys stay in the ignored root `.env.keys` file. Dotenvx decrypts the
selected file only in process memory. The explicit development flag returns the
code in the API response. It never writes the code to logs.

```bash
bun run api:migrate:local
bun run api
```

The local address is `http://127.0.0.1:3100`.

Update and validate the encrypted files with these commands:

```bash
bunx dotenvx set AUTH_EXPOSE_DEVELOPMENT_CODE true -f apps/auth-api/.env.dev -fk .env.keys
printf '%s' '<APP_PASSWORD>' | bun run env:set:smtp
bun run env:validate:dev
bun run env:validate:prod
```

Commit `.env.dev` and `.env.production`. Never commit `.env.keys`.

## Email delivery

Private Email SMTP is the primary delivery method. Use a separate app password.
Do not use the mailbox password. For local development, put the values in the
ignored `.dev.vars` file:

```dotenv
EMAIL_SMTP_HOST=smtp.resend.com
EMAIL_SMTP_PORT=465
EMAIL_SMTP_USERNAME=resend
EMAIL_SMTP_PASSWORD=<PRIVATE_EMAIL_APP_PASSWORD>
EMAIL_FROM=hello@zoya.com.ai
```

For a deployed Worker, `bun run api:deploy` decrypts `.env.production`, sends
`EMAIL_SMTP_PASSWORD` to `wrangler secret put` through standard input, builds the
Worker, and deploys it. The password is never passed as a process argument. The
other values are Worker variables. The SMTP connection uses TLS from the start
and accepts only port 465.

Use `bun run api:deploy:test` for the isolated `zoya-auth-api-test` Worker
and the `zoya-auth-test` D1 database.

As a fallback, set `EMAIL_DELIVERY_WEBHOOK_URL` to an HTTPS endpoint. Zoya
sends this JSON:

```json
{
  "email": "person@example.com",
  "code": "ABCD-EFGH",
  "expiresAt": 1787060000000
}
```

If `EMAIL_DELIVERY_WEBHOOK_SECRET` is set, the request includes a Bearer token.
Do not enable `AUTH_EXPOSE_DEVELOPMENT_CODE` in production.

## Cloudflare deployment

Create the D1 database and replace the placeholder `database_id` in
`wrangler.jsonc`. Apply remote migrations and set delivery secrets through
Wrangler. Then deploy the Worker.

```bash
bun run api:migrate:remote
bun run api:deploy
```

The service applies limits per email, per IP, per challenge, and per resend.

## Named team tunnels

The Auth API provisions one remotely managed Cloudflare Tunnel for each Zoya
team server. Each server receives stable API and Remote Mac hostnames under
`zoya.com.ai`. The desktop app receives only the connector token for its tunnel.
It never receives the Cloudflare account API token.

Each Zoya account can own one team server. The D1 database enforces this
limit with a unique user constraint, including concurrent provisioning requests.
Deleting the owned server releases the account so it can create a replacement.

Create a scoped Cloudflare API token with these permissions:

- Account · Cloudflare Tunnel · Edit for the Zoya account.
- Zone · DNS · Edit for `zoya.com.ai`.

Set `CLOUDFLARE_API_TOKEN` in the encrypted production environment. The deploy
script sends it to `wrangler secret put` through standard input. The account ID,
zone ID, and domain are non-secret Worker variables in `wrangler.jsonc`.
