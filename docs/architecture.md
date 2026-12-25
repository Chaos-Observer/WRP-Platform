# WRP Platform architecture

The portal is a replaceable client, catalog and control-plane view. A selected node remains the authority for identity, permissions, writes and durable state. The same native client can operate after a browser closes.

The web application is organized into six replaceable surfaces.

- `src/shell/` provides routing, navigation and accessible page metadata.
- `src/platform/` contains a static preview of the account, node, domain, governance and activity workbench.
- `src/worlds/` provides 3D world clients. Rendering and procedural generation are visual projections of a WRP domain, never a source of authority.
- `src/assets/`, `src/social/` and `src/content/` provide asset, social and creator surfaces with explicit companion-node boundaries.
- `src/protocol/` validates the narrow browser-to-companion contract.
- `src/security/` and `deploy/` define the static-host policy, CSP and cache rules.

The control-plane view is documented in [platform-console.md](platform-console.md).

Every playable world exports a shared content manifest from `src/worlds/manifest.ts`. The manifest binds a stable catalogue ID to a DomainId, generator algorithm and version, deterministic seed, rules profile, content digest and replay checkpoint. World clients may render that projection locally, but only the selected DomainInstance can confirm account actions, scarce assets, AI memory and durable events.

The current Web source version is `0.1.0-alpha.13`. The controlled release directory records the exact portal archive and separately labels the previously verified native payload boundary. It deliberately displays “not connected” and “pending verification” states instead of fabricating global availability.

The current release uses Rust QUIC for node communication and tightly scoped native companions for browser sessions. The Caddy deployment applies an explicit Content Security Policy and isolates local browser calls. A loopback bridge never becomes a domain host. Its configuration pins one WRP service, identity, origin and capability before accepting requests.

The packaged portal can work without runtime nodes, global discovery or public IPv6. A local fixture is useful for interface verification. It does not establish global reachability, multi-operator trust or production security.

See the [deployment guide](deploy-openwrp-space.md) and [joint verification](verification.md). The protocol and Rust runtime contracts live in the adjacent `WRP` repository.
