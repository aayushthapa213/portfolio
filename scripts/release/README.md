# Launching the landing: two steps, with a way back

Cloudflare refuses a rollback across a Durable Object migration. So the migration goes out first, alone:

- **a** = today's live site (`88aec59`) plus only the `Budget` class. Branch `fm/v9-cutover-a`. Visitors see no change.
- **b** = the landing. If it fails, roll back to the version id of **a**; no migration lies between them.

The first mate runs these. Git Bash. Wrangler is pinned at 4.177.0 and must be logged in (`npx wrangler@4.177.0 whoami`).

**Never run `npm run deploy:prod` inside the step a checkout.** At `88aec59` it deploys static files only and removes
the AI. Use only the commands below.

## 0. Prepare

From the main checkout, `C:/Users/Student/orca/projects/finding-aayush`. `REL` is the checkout to launch (the merged
landing, which must contain `fm/v9-server`):

```bash
export REL=C:/Users/Student/orca/projects/finding-aayush-wt/v9-integ
export A=C:/Users/Student/orca/projects/finding-aayush-wt/cutover-a
export W="npx -y wrangler@4.177.0"
git worktree add "$A" fm/v9-cutover-a
(cd "$A" && npm ci && npm run build)
(cd "$REL" && npm ci && npm run build)
(cd "$REL" && node scripts/release/config.mjs "$A" "$REL")
```

Expect: both builds succeed, then three `ok:` lines. `STOP:` means do not continue.

Note what is live now:

```bash
$W deployments list --name finding-aayush | tee /tmp/live-before.txt | tail -8
curl -s https://aayush04.com.np/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'
```

Expect (as of 2026-12-24): newest version `6dea63fb-eccc-4db5-b331-dca91e0e3f2a`, entry `assets/index-Cwtdic2x.js`. A build
of `88aec59` produced a byte-identical `index.html`. If either differs, something was deployed since: stop and find out
what, because step a would replace it.

## 1. Rehearsal, on the Worker `aayush04-rehearsal`

Why it cannot touch production: the generated `wrangler.rehearsal.jsonc` names `aayush04-rehearsal` itself (no `--name`
to forget), has no routes (the domains are attached to `finding-aayush` and stay there), has its own Durable Object
storage and its own rate limit ids. The one shared thing is the account's daily neuron allowance (`--ai`: about 10 a run).
**Every command below uses `wrangler.rehearsal.jsonc`. If you see `wrangler.brain.jsonc` in this section, stop.**

### 1a

```bash
(cd "$A" && $W deploy -c wrangler.rehearsal.jsonc --message "rehearsal a")
```

Expect: bindings `BUDGET (Budget)`, `AI`, `ASSETS`, two rate limits; a `https://aayush04-rehearsal.<sub>.workers.dev`
address; a `Current Version ID`. No line naming `aayush04.com.np`. Then (a new workers.dev address can take a minute):

```bash
export R=https://aayush04-rehearsal.<sub>.workers.dev
export VA=<Current Version ID of rehearsal a>
(cd "$REL" && node scripts/release/check.mjs a $R "$A" --ai)
```

Expect: `all passed`.

### 1b

```bash
(cd "$REL" && $W deploy -c wrangler.rehearsal.jsonc --message "rehearsal b")
(cd "$REL" && node scripts/release/check.mjs b $R "$REL" --ai)
```

Expect: a new version id, no migration error, `all passed`. Open `$R` in a browser: the landing.

### 1c. Roll back to a

```bash
(cd "$REL" && $W rollback $VA -c wrangler.rehearsal.jsonc --message "rehearsal rollback" -y)
(cd "$REL" && node scripts/release/check.mjs a $R "$A")
```

Expect: `SUCCESS  Worker Version <VA> has been deployed to 100% of traffic`, then `all passed` (allow a minute), and `$R`
shows the old site again. **If the rollback is refused, do not launch.**

Then roll forward once, to know that works after a rollback:

```bash
(cd "$REL" && $W deploy -c wrangler.rehearsal.jsonc --message "rehearsal b again")
(cd "$REL" && node scripts/release/check.mjs b $R "$REL")
```

### 1d. Production untouched

```bash
$W deployments list --name finding-aayush | diff - /tmp/live-before.txt && echo unchanged
curl -s https://aayush04.com.np/ | grep -o 'assets/index-[A-Za-z0-9_-]*\.js'
```

Expect: `unchanged` (banner lines aside) and the same entry file as in step 0.

## 2. Launch, on the Worker `finding-aayush`

### 2a

```bash
(cd "$A" && $W deploy -c wrangler.brain.jsonc --name finding-aayush --message "cutover a")
(cd "$REL" && node scripts/release/check.mjs a https://aayush04.com.np "$A" --ai)
(cd "$REL" && node scripts/release/check.mjs a https://www.aayush04.com.np "$A")
```

Expect: the deploy lists `BUDGET (Budget)` and prints a `Current Version ID`; `all passed` twice; the site looks exactly
as before (also walk into the world and talk to the robot once). Record the id, it is the way back:

```bash
export PA=<Current Version ID of cutover a>
```

If 2a itself fails: there is **no rollback** to the earlier version (that is the migration). Fix forward: correct and
deploy step a again. It differs from today's site by one unused class, and 1a has just proved it. Last resort: move the
two domains back to the Worker `aayush-portfolio` (`cutover-rollback.json`), which brings back the older site, not today's.
Never write a `deleted_classes` migration: it deletes the stored data.

### 2b

```bash
(cd "$REL" && $W deploy -c wrangler.brain.jsonc --name finding-aayush --message "cutover b: landing")
(cd "$REL" && node scripts/release/check.mjs b https://aayush04.com.np "$REL" --ai)
(cd "$REL" && node scripts/release/check.mjs b https://www.aayush04.com.np "$REL")
```

Expect: `all passed` twice. Then by hand: open the site on a phone and a desktop, ask one question by voice and one by
typing, open a project, walk into the world and back.

### Rollback of the launch

```bash
(cd "$REL" && $W rollback $PA -c wrangler.brain.jsonc --name finding-aayush --message "landing rolled back" -y)
(cd "$REL" && node scripts/release/check.mjs a https://aayush04.com.np "$A")
```

Expect: `SUCCESS ... <PA> ... 100% of traffic`, then `all passed` and the old site. Domains are not changed by a rollback.
To launch again, repeat 2b.

## 3. Clean up

```bash
$W delete aayush04-rehearsal
rm "$A/wrangler.rehearsal.jsonc" "$REL/wrangler.rehearsal.jsonc"
```

Expect: it asks to confirm and names `aayush04-rehearsal` only. Answer no if it names anything else. Keep the
`fm/v9-cutover-a` checkout until the landing has been live for a few days.

## Notes

- The domains were attached to `finding-aayush` on 2026-12-09 outside the config, and stayed through later deploys with no
  `routes` (18 Dec). The rehearsal has no domains, so the check after 2a is what confirms it again.
- Later releases must keep the `migrations` entry `v1` and the `Budget` export. A new migration blocks rollback across it.
- The preview Worker `aayush04-preview` uses the same rate limit ids as production and the same neuron allowance.
- Workers logs are off in the landing's config (`observability`, `logpush`). `wrangler tail` still shows live requests,
  with headers, to whoever is logged in and watching; nothing is stored.
- Rehearsed on 2026-12-24 (a, b, rollback to a, b again, rollback to a): every step worked and production was untouched.
  After a rollback, old and new answers mixed for up to about 40 seconds, so `check.mjs` now waits for the right build.
