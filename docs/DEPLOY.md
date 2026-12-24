# Deploying

The one config is `wrangler.brain.jsonc`: the site and its AI (`/api/*`). There is no `wrangler.jsonc` any more; it
deployed static files only and would have removed the AI. **Always pass `-c wrangler.brain.jsonc`.** A bare
`wrangler deploy` is never right here.

`main`, and every worktree made before this change, still holds the old static config and the old `deploy:prod`. Until
`main` has the merged landing, do not run `npm run deploy:prod` or `wrangler deploy` there.

| Worker | Holds | Command |
|---|---|---|
| `finding-aayush` | the live site; `aayush04.com.np` and `www.aayush04.com.np` are attached to it | `npm run deploy:prod` from the released checkout |
| `aayush04-preview` | preview (the config's own name) | `npm run build`, then `npx wrangler deploy -c wrangler.brain.jsonc` |

Deploys are the first mate's.

## Releasing the landing

The first release with the `Budget` Durable Object goes out in two steps, because Cloudflare cannot roll back across its
migration. Follow [scripts/release/README.md](../scripts/release/README.md), not `npm run deploy:prod`. Later releases
can use `npm run deploy:prod`; keep the migration `v1` and the `Budget` export.

## Domains

Both custom domains moved from `aayush-portfolio` to `finding-aayush` on 2026-12-09. They are attached in Cloudflare, not
in the config: a deploy or rollback does not touch them. Do not change DNS records.

After any release, check both:

```sh
curl -sI https://aayush04.com.np/
curl -sI https://www.aayush04.com.np/
```

Expect `HTTP 200` and a `cf-ray` header. `cf-ray` shows Cloudflare answered, not which Worker: check the page content too.

## Roll back

For a bad release, roll the Worker back to the version id noted before it (see the runbook). That leaves the domains
alone.

The last resort moves both hosts to the older site on `aayush-portfolio`. A host cannot be attached to two Workers, so the
site is down for a short while.

1. In Cloudflare, remove both hosts' custom domains from `finding-aayush`.
2. Attach both to `aayush-portfolio`.
3. Run the two `curl -sI` checks above and check the content.

`aayush-portfolio` needs its own secrets and bindings, which it still has. The new site needs none of them; do not copy
them to `finding-aayush`.

## Local and checks

- **Local:** `npm run build`, then `npx wrangler dev -c wrangler.brain.jsonc` and open `http://127.0.0.1:8787`. The AI
  binding calls Cloudflare even locally, so it needs a logged-in wrangler and spends the account's free neurons.
- **What it needs:** the `AI`, `ASSETS` and `BUDGET` bindings and the two rate limits, all in the config. No secrets, KV,
  D1 or routes. `public/_headers` allows the microphone for this origin.
- **Check after deploy:** `GET /api/health` returns `{"ok":true,...}`; then open the site and ask a question.
- **Without the Worker** (any static host) the robot's chat still opens and navigates by keyword; free-form questions get
  the "I'm tired" line.
- **Fixed robot voice lines** are pre-rendered in `public/audio/aj/`. After changing them in
  `src/features/chat/intents.ts`, run `node scripts/render-voice-clips.mjs` against the local Worker.
- **End-to-end check:** `node scripts/check-chat-e2e.mjs` (mocked AI; `--browser` is real Chrome and spends neurons).
- **Answers:** `node scripts/ask-questions.mjs <base url> <questions.json>` (spends about 6 neurons a model question).
