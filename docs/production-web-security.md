# Production Web alpha policy

## Build and serving boundary

The built portal uses a restrictive Content Security Policy through Vite preview headers and an operator header manifest. `deploy/Caddyfile.example` is an equivalent deployment example. It requires the operator to supply the real hostname, certificate automation policy and static-file path. The Caddy template has not been launched in acceptance tests. Vite preview is a local validation server. It is not the public deployment service.

The policy allows same-origin application scripts, styles, fonts and immutable resources. It refuses inline scripts, eval, plugins, base URL changes and embedding in other origins. Referrers are suppressed. Camera, microphone, location and payment permissions are disabled in this alpha. Adding voice or other device features requires an explicit future policy and user permission flow. These headers do not establish content sandboxing for arbitrary creator code. Creator JavaScript is not loaded into this origin.

## Companion access

The current production browser hop permits numeric IPv4 loopback HTTP on the user-owned companion's ephemeral port. The native companion independently connects to the selected world over authenticated QUIC with the configured IPv6 or IPv4 destination. The local browser hop and the global node path have different address families and trust boundaries.

An actual Chrome policy probe found that literal IPv6 host sources such as `http://[::1]:*` are rejected by its CSP parser. The alpha policy therefore does not silently broaden connect-src to all HTTP hosts. The executable companion already defaults to `127.0.0.1`, and that is the documented production browser entry. The library's IPv6 loopback bind remains available to compatible native or separately reviewed clients. A future browser adapter can define another authenticated origin mechanism after interoperability tests.

HTTPS public-origin to loopback permission, local-network browser prompts, multiple browser vendors, public deployment and cross-network browser acceptance remain unverified. A successful local preview test does not satisfy them.

## Validation

The production Playwright configuration serves the actual Vite build at port 4181. It reruns the complete world scenarios against built assets and adds a browser-enforced policy scenario. That scenario checks response headers, blocked inline script execution and blocked external fetch. The real connected-world scenario starts its companions with the exact chosen test origin, and verifies lost-acknowledgement recovery and the complete shared world loop under the production policy.

The deployment manifest and Caddy example are compared with the source policy in unit tests. Headers still need inspection at the real reverse proxy after deployment. HSTS is supplied only by the HTTPS deployment example. Do not infer HTTPS protection from a loopback HTTP test.
