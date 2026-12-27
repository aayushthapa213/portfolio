# Release checks

Two scripts for a release that adds a Durable Object migration, which Cloudflare cannot roll back across. Such a
release goes out in two steps: **a** is the live site plus only the new class, **b** is the new site. If b fails,
it can be rolled back to a. Neither script deploys anything.

- `node scripts/release/config.mjs <checkout of a> <checkout of b>` runs before a release. It reads each
  checkout's `wrangler.brain.jsonc`, stops if a config can reach a domain, lacks the `Budget` class, has changed
  files or a stale build, or if the two differ in migrations. Then it writes `wrangler.rehearsal.jsonc` beside
  each, for a rehearsal Worker with no domains. Step a's commit is pinned in the script (`STEP_A`), so set it
  for the release at hand.
- `node scripts/release/check.mjs a|b <base url> <checkout> [--ai]` runs after each deploy or rollback. It checks
  that the address serves that checkout's build and that the API behaves as that step should. `--ai` also asks
  the model and spends a little of the daily allowance.
