# First-party Web product

## Product role

This Web product is one official entry into the decentralized WRP network. Independent clients have equal protocol access. All services described below run on WRP nodes. A user should be able to discover public worlds, understand who operates them, create or join a community, manage identity and permissions, collaborate with AI agents, and enter a world without first installing a native application. The browser experience shares the same protocol-backed identity and world state as future desktop, mobile, and XR clients.

This is the official portal and Web client. It is not the hosting authority for accounts, worlds, communities, message content, asset ownership, simulation, or AI delegation. Users can select nodes and third-party directories. An official index is one replaceable discovery provider. The cross-project contracts and readiness boundaries live in the [shared WRP release design](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/project/release-design/README.md) and its [machine-readable acceptance register](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/specs/release/v1-design-plan.json).

Web includes three connected surfaces with clear security boundaries.

1. **Public site and documentation** for the project, operator directory, public world pages, creator examples, status, and help. Public pages should be indexable where creators choose public visibility.
2. **Authenticated workspace** for account and recovery settings, profile, social graph, inbox, communities, asset library, AI delegations, creation, publishing, and operator tools.
3. **Browser world client** for discovery-to-entry, 2D inspection, avatar or agent presence, voice and text channels where enabled, world actions, and progressive 3D rendering.

These surfaces may share design components and APIs. Authentication state, user-generated content, and untrusted world packages must be isolated according to their risk.

## Initial information architecture

- Home and project introduction
- Explore worlds, collections, creators, and events
- World detail with operator, runtime profile, rules, age or content notices, connection status, and join requirements
- Sign-in, account creation, passkey or other supported authentication, recovery, active sessions, and identity keys
- Personal profile, follows, communities, blocks, and privacy controls
- Inbox, direct conversations, group rooms, notifications, and presence preferences
- Creator studio for world manifests, assets, stories, regions, agent definitions, permissions, preview, publishing, version history, and export
- Asset library for owned or referenced items, provenance, custody, transfers, and access grants
- AI agent control panel for delegated tools, scope, limits, activity, approvals, and revocation
- Browser world view with accessible 2D and optional 3D modes
- Operator console for health, authority, checkpoints, replication, moderation queues, incidents, upgrades, and audit history

A surface is shown only when the current operator and user have the required capability. A successful login alone never implies permission to edit a world, transfer an item, or authorize an AI agent.

## Portal independence and data ownership

Treat the portal as a cacheable client of signed WRP records. Public documentation and static presentation can be mirrored. Portal traffic must not become the only route between a user and their chosen node. Signed domain manifests, approved endpoints, recent verified checkpoints, operation IDs, and recovery evidence belong in an exportable user-selected profile.

Authenticated views show which authority produced a result and which path retrieved it. Asset balances are verified projections from the applicable asset domains. Community content and group ciphertext come from the selected social service. The portal cannot synthesize an account-control, quorum, ownership, or MLS receipt. Users can replace the official directory and export domain references, public keys, approved grants, checkpoints, and unresolved operations.

Public publishing and authenticated application state remain separately configurable origins. Per-domain credentials are short-lived and audience-bound. The browser does not store account-root or voting secrets. A user-selected companion or native secure client signs higher-risk operations. Browser-only authentication explicitly discloses its narrower key custody and recovery boundary.

## Frontend architecture

- Build a typed application shell around generated or validated API contracts. Keep domain rules in shared, testable client modules rather than view components.
- Render public pages server-side or statically where useful for performance and discovery. Use authenticated application routes for private account and operational data.
- Keep the public site and authenticated workspace on separately configurable origins. Avoid placing long-lived credentials in browser-readable storage. Prefer secure, same-site cookies or short-lived, audience-bound credentials with rotation and revocation.
- Separate the world renderer from the authoritative runtime adapter. Renderer plugins receive scoped, validated projections and submit signed or authenticated intent through platform APIs.
- Load large world assets on demand. Verify package manifests, content hashes, origin policy, and declared compatibility before use. Never execute arbitrary creator-supplied JavaScript in the platform origin.
- Use a service worker only for static shells and explicitly cacheable immutable content. Do not queue irreversible operations for silent background replay. Pending user actions must retain their operation identifiers and visibly resolve to committed, rejected, or unknown.
- Keep portal-serving functions separate from WRP domain services. An aggregation API may combine display views, but must preserve signed origins and source positions and may not fabricate quorum, ownership, account-control, or MLS evidence.
- Generate or validate TypeScript contracts from versioned WRP schemas. Use explicit adapters per wire profile. Automatic schema coercion must never turn an unknown authorization or transaction result into success.
- Offer a common interaction model across pointer, keyboard, touch, screen reader, gamepad, and future XR inputs. Respect reduced-motion and audio preferences.

## Progressive world experience

The entry path should be fast and useful before the 3D scene is ready. Load world identity, operator and policy information, a lightweight map or scene summary, and connection state first. Then progressively load geometry, textures, audio, and optional AI features according to device and network capabilities.

- WebGPU is an enhancement when available. Provide WebGL and 2D or text fallbacks. Do not make WebGPU availability a protocol requirement.
- Respect memory, thermal, battery, bandwidth, and accessibility preferences. Let users lower quality or disable motion and spatial audio.
- Render distant or inactive regions from snapshots and lower-detail representations. Request authoritative interaction only for active scopes.
- Label simulation delay, stale projections, reconnect state, and unresolved actions. Never make visual smoothness imply that an action has committed.
- Keep interpolation and prediction cosmetic unless the selected runtime profile explicitly defines the predicted outcome and reconciliation rule.

## Browser transport and global connectivity

Browsers commonly connect through HTTPS and HTTP/3 where available. Use WebTransport only when the browser, server, and network path support the required profile. Keep a compatible authenticated fallback, such as WebSocket over TLS, for constrained environments. Transport fallback must preserve message authentication, authorization, operation keys, ordering requirements, and replay behavior.

The web client must not assume that browser QUIC use exposes the peer's network address or creates a general-purpose peer-to-peer socket. Direct peer paths, IPv6, relays, and local acceleration are selected and authenticated by the platform networking layer. Local discovery never substitutes for public-world discovery.

For intermittent networks, the client may cache public immutable content and prepare offline drafts. It should clearly distinguish local drafts from shared world state. Conflict resolution and write acceptance are determined by the authoritative runtime profile.

## Security and privacy

- Apply a restrictive Content Security Policy, Trusted Types where practical, output encoding, CSRF defenses, and origin isolation for untrusted content.
- Use secure cookie attributes, session rotation, short-lived authorization, explicit logout and remote session revocation. Protect account recovery as a high-risk path.
- Request AI permissions at the point of use with a clear principal, scope, duration, budget, and effect summary. Provide a visible activity record and immediate revocation control.
- Keep secrets and private messages out of analytics, URLs, referrers, public caches, and error reports. Minimize presence exposure and make visibility configurable.
- Treat user-created descriptions, media, scene packages, shaders, and AI outputs as untrusted input. Scan, sandbox, rate limit, and moderate according to the deployed service policy.
- Provide reporting, blocking, muting, safety settings, and operator escalation without granting a central operator invisible authority over independently hosted worlds.

## Performance and reliability budgets

Budgets must be measured on representative low-end mobile, average desktop, and high-end immersive devices. Establish project-specific numeric thresholds before declaring a release profile. Track at least public page response, time to interactive shell, time to world summary, time to first controllable scene, frame-time distribution, memory, transferred bytes, reconnect time, and pending-operation resolution.

Use real-user monitoring only with clear privacy limits. Report percentiles and device/network cohorts, not a single best-case benchmark. A fast cached visit must not hide cold-start or weak-network failure.

## Web release gates

1. Keyboard and screen-reader navigation for account, creation, world entry, and safety controls.
2. Browser compatibility and graceful 2D fallback when advanced graphics or realtime APIs are missing.
3. Cross-origin, XSS, CSRF, session fixation, token leakage, package-loading, and AI-delegation security tests.
4. Lost acknowledgement, reconnect, duplicate submission, stale projection, permission revocation, and history-required user flows.
5. Performance checks on agreed devices and constrained network profiles.
6. End-to-end tests against local multi-process worlds, then independent operators and public IPv6/IPv4 access paths where supported.
7. Clear status and recovery UX whenever authority or history cannot be verified.

## Delivery stages

- **Web foundation**: public project site, documentation, account shell, accessible navigation, API contract generation, security headers, error and status states.
- **Community workspace**: identity settings, profiles, discovery, groups, inbox, blocks, privacy, notifications, and federated operator links.
- **Creator studio**: versioned world packages, assets, previews, export, publish workflow, provenance, and AI agent permissions.
- **World client**: read-only world entry, reconnectable live state, 2D map and activity feed, then progressive 3D and embodied interaction.
- **Operator console**: deployment health, authority and checkpoint view, recovery actions, moderation workflows, and auditable upgrades.

Each stage needs protocol-backed acceptance tests and user research. Do not present a visual prototype as a functioning federated service.
## Current Helios local and connected slices

The Helios route now contains a local walkable coast profile. A fixed 100 ms browser loop shares integer millimetre movement vectors with `WRP/crates/wrp-world`. The player approaches three marked resources, gathers each once, returns to the outpost and builds a beacon. The scene uses a bounded terrain mesh, PBR materials, shadows, vegetation instances, keyboard controls and touch movement buttons.

Local mode labels its results as local. An explicit connected mode uses a user-owned Rust loopback companion and the configured authenticated QUIC world host. It renders host-confirmed shared players, submits revision-conditional actions and preserves original pending operations across reload in world/actor-scoped sessionStorage. Short-lived capabilities remain only in browser memory. Neither mode creates a stable account or mints a transferable ledger asset. The shared SVG map and task panel remain operable if the renderer cannot initialize or loses its WebGL context. Browser tests cover the loop at 1280 and 390 pixel widths and the fallback path.


A real-browser scenario connects two independent contexts through two Rust companions to a single host or a fixed three-voter group. The replicated variant also stops the initial leader before recovery. It completes three gathers, return and beacon construction. The first gather loses its acknowledgement, then reload and original-key lookup resolve the outcome. This is a local IPv6 QUIC and loopback HTTP test. Public-world discovery, cross-network browser acceptance, multiple authorities, production account APIs, federated social service and E2EE remain unimplemented. The sidebar describes the static portal directory and makes no claim about an individual world's current connection.
