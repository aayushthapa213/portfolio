# Production cut-over

The production hostname remains on the existing `aayush-portfolio` Worker until the first mate authorizes cut-over. This repository's `wrangler.jsonc` intentionally has no routes.

## Deploy and verify the new Worker

1. From the release branch, run `npm run deploy:prod`. This builds `dist/` and deploys the asset-only Worker named `finding-aayush`.
2. Open `https://finding-aayush.<account-subdomain>.workers.dev/` and verify the landing page, navigation, projects, 3D journey, the Aayush Jr. guide robot, contact links, and security headers before changing any production routes.
3. Check the Worker response and Cloudflare request ID:

   ```sh
   curl -sI https://finding-aayush.<account-subdomain>.workers.dev/
   ```

   Confirm `HTTP 200`, the expected security headers, and a `cf-ray` response header.

## Move production traffic

Cloudflare cannot attach the same host routes to both Workers at once. Detach the production custom domains/routes from `aayush-portfolio` first, then attach them to `finding-aayush`; expect a short handoff gap between those actions. Do not change DNS records as part of this Worker route move.

1. In Cloudflare, remove `aayush04.com.np/*` and `www.aayush04.com.np/*` from the old `aayush-portfolio` Worker (including any matching custom-domain attachment).
2. Attach both `aayush04.com.np/*` and `www.aayush04.com.np/*` to `finding-aayush`.
3. After each route change, check both hostnames:

   ```sh
   curl -sI https://aayush04.com.np/
   curl -sI https://www.aayush04.com.np/
   ```

   Confirm the expected response and a fresh `cf-ray` header. Verify the page content as well: `cf-ray` confirms Cloudflare handled the request, but does not identify which Worker served it. Check DNS resolution and Cloudflare cache behavior if responses do not match the new Worker.

## Roll back

The old/new Worker route handoff has the same short gap in reverse; a route must be detached from `finding-aayush` before it can be reattached to `aayush-portfolio`.

1. Remove `aayush04.com.np/*` and `www.aayush04.com.np/*` (and any matching custom-domain attachment) from `finding-aayush`.
2. Reattach both hosts to `aayush-portfolio`.
3. After each route change, run the two `curl -sI` checks above and confirm the expected response, a fresh `cf-ray`, DNS resolution, and cache behavior.

The new site is static and has no backend: the old Worker's secrets are **not needed**, and its bindings are **not needed**. Do not copy old secret values or bindings to `finding-aayush`.
