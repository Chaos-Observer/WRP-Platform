# Deploy the WRP web portal

The WRP web portal is a static client. It does not host accounts, consensus, messages, public node discovery or AI execution. Selected WRP nodes remain under their operators' control.

## Release gates

A preview artifact is ready for a static host when these commands pass with Node.js 24 and pnpm 11.

```powershell
pnpm install --frozen-lockfile
$env:WRP_REQUIRE_CLEAN = '1'
pnpm check
pnpm test:browser:production
```

Use the [joint verification prerequisites](verification.md) for connected tests. Keep both checkouts clean. The build creates one directly addressable HTML entry point for each page. Hashed JavaScript and CSS use `/static/`. The route contract, CSP, startup budget and content metadata are checked against the exact release output.

## Cloudflare Pages

Use **Workers & Pages → Create → Pages → Upload assets**, then upload the complete contents of `dist/`. The [generated `_headers` file](../tools/static-site.ts) enforces the response policy and one-year immutable caching for hashed assets. Configure `openwrp.space` as the custom domain after Cloudflare verifies DNS control. Cloudflare Pages reads `_headers` from the artifact, including the restrictive Content Security Policy. Confirm that every generated route returns its matching HTML file after deployment.

The verification workflow exports `wrp-platform-dist` after successful browser tests. Retain the matching source checkouts and the complete unmodified artifact for comparison. The `release-manifest.json` lists every deployed byte and the two source commit identifiers. It is an unsigned build inventory, not an independent attestation. To verify an available production origin after DNS is active:

```powershell
pnpm verify:site
```

To verify a local HTTP server, run `node tools/check-site.mjs http://127.0.0.1:4181` while `pnpm preview --port 4181 --strictPort` is running in another shell. The checker accepts the production origin or numeric loopback. It checks the public HTML routes, policy headers, immutable cache rules, public file digests and 404 handling. The host can consume `CNAME` and `_headers` without exposing them as public URLs.

## Self-hosted Caddy

Copy `dist/` as a complete versioned directory to the host and adapt [the Caddy site configuration](../deploy/Caddyfile.openwrp.space). Caddy terminates TLS and applies the same CSP and caching policy. The configuration does not request blanket `includeSubDomains` HSTS, so unrelated domains remain unaffected.

Run `caddy validate --config /etc/caddy/Caddyfile` before reload. Switch the active symlink only after the copy is complete. Retain the preceding immutable bundle for rollback.

## DNS, TLS and operational checks

Configure the DNS records required by the chosen host. Cloudflare Pages requires Cloudflare-verified domain control. Self-hosting requires reachable A or AAAA records and inbound HTTPS. Enable TLS and redirect HTTP before announcing the site.

From independent networks verify the apex and `www` choices used by DNS, IPv4 and IPv6 separately, a page route, a missing asset, and the response policy including CSP, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Permissions-Policy`, HSTS and `Cache-Control`.

A deployment is live only when its public HTTPS responses pass the checks above. If the check fails, restore the previous complete artifact and verify it against its matching inventory before reopening traffic. Pages and Caddy static hosting provide the web files only. They do not make a WRP node globally reachable.
