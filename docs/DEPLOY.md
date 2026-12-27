# Deploying

The one config is `wrangler.brain.jsonc`: the site and its AI (`/api/*`). Always pass `-c wrangler.brain.jsonc`.

| Worker | Holds | Command |
|---|---|---|
| `finding-aayush` | the live site, on `aayush04.com.np` and `www.aayush04.com.np` | `npm run deploy:prod` from the commit being released |
| `aayush04-preview` | a preview (the config's own name) | `npm run build`, then `npx wrangler deploy -c wrangler.brain.jsonc` |

The preview uses the same rate limit ids and the same daily AI allowance as the live site.

## Durable Object migration

Cloudflare cannot roll back across a Durable Object migration. Keep the migration `v1` and the `Budget` export.
A new migration needs its own release, on its own, before code that depends on it. Never write a
`deleted_classes` migration: it deletes the stored data. See [scripts/release](../scripts/release/README.md).

## Release and check

1. Note the live version id: `npx wrangler deployments list --name finding-aayush`.
2. `npm run deploy:prod`.
3. Check both hosts, and the page content:

```sh
curl -sI https://aayush04.com.np/
curl -sI https://www.aayush04.com.np/
curl -s https://aayush04.com.np/api/health
```

Then open the site and ask a question. The custom domains are attached in Cloudflare, not in the config, so a
deploy or rollback does not touch them.

## Roll back

```sh
npx wrangler rollback <version id> -c wrangler.brain.jsonc --name finding-aayush
```

Always give the id.

## Local and other checks

- `npm run build`, then `npx wrangler dev -c wrangler.brain.jsonc` and open `http://127.0.0.1:8787`. The AI binding
  calls Cloudflare even locally, so it needs a logged-in wrangler and spends the account's allowance.
- The config names everything the Worker needs: the `AI`, `ASSETS` and `BUDGET` bindings and two rate limits. No
  secrets, KV, D1 or routes. Request logs are off.
- On a static host without the Worker the site still answers common questions; other questions get no model reply.
- Fixed robot voice lines are pre-rendered in `public/audio/aj/`. After changing them in
  `src/features/chat/intents.ts`, run `node scripts/render-voice-clips.mjs` against the local Worker.
- `node scripts/check-chat-e2e.mjs` (mocked AI; `--browser` uses real Chrome and spends allowance).
- `node scripts/ask-questions.mjs <base url> tests/unit/ai-questions.json` asks the live questions and spends
  allowance; `--count` shows how much first.
