# Launching the landing: two steps, with a way back

Cloudflare refuses a rollback across a Durable Object migration. So the migration goes out first, alone:

- **a** = today's live site (`88aec59`) plus only the `Budget` class. Branch `fm/v9-cutover-a`. Visitors see no change.
- **b** = the landing. If it fails, roll back to the version id of **a**; no migration lies between them.

The first mate runs these. Git Bash. Wrangler is pinned at 4.177.0 and must be logged in (`npx wrangler@4.177.0 whoami`).

**Until `main` has the merged landing, never run `npm run deploy:prod` or a bare `wrangler deploy` in any checkout but
the one being launched.** In `main`, in the step a checkout and in the older worktrees, both deploy static files only to
the live Worker and remove the AI. Use only the commands below.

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

Expect: both builds succeed, then a `step a:` and a `step b:` line with their commits, then three `ok:` lines. Step a must
be `d275e80`; step b must be the commit approved for launch. `STOP:` means do not continue.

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

**First, the build that launches must be the build that was rehearsed.** With `REL` clean and at the approved commit:

```bash
(cd "$REL" && git log -1 --oneline && npm ci && npm run build && node scripts/release/config.mjs "$A" "$REL")
```

Then repeat 1b and 1c with this exact build, and do not build or merge anything in `REL` before 2b. If `REL` changes
afterwards, start this section again.

### 2a

```bash
(cd "$A" && $W deploy -c wrangler.brain.jsonc --name finding-aayush --message "cutover a")
(cd "$REL" && node scripts/release/check.mjs a https://aayush04.com.np "$A" --ai)
(cd "$REL" && node scripts/release/check.mjs a https://www.aayush04.com.np "$A")
```

Expect: the deploy lists `BUDGET (Budget)` and prints a `Current Version ID`; `all passed` twice; the site looks exactly
as before (also walk into the world and talk to the robot once).

**Save the id at once: it is the only way back.** A terminal can close. (The list can recover it: it is the deployment
with the message `cutover a`.)

```bash
export PA=<Current Version ID of cutover a>
echo "$PA" > C:/Users/Student/orca/projects/finding-aayush/.firstmate/cutover-a-version.txt
$W deployments list --name finding-aayush | tail -8
```

Expect: the newest deployment is `$PA` at 100%. Today's page and step a's are identical, so this list, not `check.mjs`,
proves that 2a went live. **Never run `wrangler rollback` without the id:** it would pick a version itself.

If 2a itself fails: there is **no rollback** to the earlier version (that is the migration). Fix forward: correct and
deploy step a again. It differs from today's site by one unused class, and 1a has just proved it. Last resort: move the
two domains back to the Worker `aayush-portfolio` by hand, following [Roll back](../../docs/DEPLOY.md#roll-back). The ids
are in `C:/Users/Student/orca/projects/finding-aayush/.firstmate/deliverables/cutover-rollback.json`, which is a record, not
a script. Both hosts must be detached before they can be attached again, so the site is down for a short while, and what
comes back is the older site, not today's.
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
export PA=$(cat C:/Users/Student/orca/projects/finding-aayush/.firstmate/cutover-a-version.txt); echo "$PA"
(cd "$REL" && $W rollback $PA -c wrangler.brain.jsonc --name finding-aayush --message "landing rolled back" -y)
(cd "$REL" && node scripts/release/check.mjs a https://aayush04.com.np "$A")
```

Expect: `SUCCESS ... <PA> ... 100% of traffic`, then `all passed` and the old site. Domains are not changed by a rollback.
To launch again, repeat 2b.

## 3. Clean up

Do this as soon as the rehearsals are done, the one in section 2 included. The rehearsal Worker is public, and its AI
calls spend the same daily allowance as production while counting against its own budget.

```bash
$W delete aayush04-rehearsal
rm "$A/wrangler.rehearsal.jsonc" "$REL/wrangler.rehearsal.jsonc"
```

Read the name in the command before pressing enter. In a terminal wrangler asks to confirm; **without an interactive
terminal (an agent, a script) it answers yes by itself**, so there is no second chance. Expect it to name
`aayush04-rehearsal` only. Keep the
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
