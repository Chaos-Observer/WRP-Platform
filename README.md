# WRP Platform

[简体中文](README.zh-CN.md) · [Runtime and protocol](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) · [Verification](docs/verification.md) · [Deployment](docs/deploy-openwrp-space.md)

**An open web client for worlds operated by their participants.** Explore three interactive environments in a browser, create a seeded island or connect a local Rust companion to a WRP node you choose. Identity, permissions, assets and shared state stay with the selected domains. Closing the portal leaves the nodes and independent clients running.

**0.1.0-alpha.5 · Controlled preview.** Use synthetic data. The directory is static and makes no live availability claims. Public federation, production key custody and end-to-end encrypted messaging are outside this build.

## Try the combined preview

For a five-service trial, verify the combined ZIP digest and start `Suite.cmd` on Windows or `./bin/wrp-trial suite` on Linux. Two pilots can enter three worlds, transfer experimental alloy and try consent-based synthetic messaging. Five independent groups share one machine for up to 30 minutes. Each service authenticates its own sessions.

For a smaller session, extract the verified combined WRP build and run `Play.cmd` on Windows or `./bin/wrp-trial play` on Linux. Open the printed URL in two tabs, choose different pilots and join the same outpost. Collect samples separately, meet at the beacon and hand them to the builder. The Rust processes keep the shared state while the terminal is running. Press Enter to stop. This local session is disposable and requires no account or development tools.

Use `Check.cmd` or `./bin/wrp-trial check --report ../result.json` to run a single-machine crash recovery test. On the account page, the report reader checks the JSON in memory without uploading it.

## Run locally

Use Node.js 24 and pnpm 11. The portal runs without an account or a hosted API.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the loopback address printed by Vite. Choose a world in the directory. A keyboard, touch controls and a fallback map are available on the ground missions.

| Experience | In the browser | Through a selected node |
| --- | --- | --- |
| Helios outpost | Gather samples and build a beacon | Share positions, hand off samples and build together |
| Alpine station | Calibrate instruments and return to base | Share observations and recover a pending upload |
| Pelagos atoll | Generate terrain, restore habitats and export a survey | Join an account-authorized survey, reconcile lost replies and export confirmed actions |
| Community and messages | Inspect connection options | Apply consent, contact, room and mailbox rules |
| Assets | Review a pending operation in the current session | Transfer, reserve and look up the original operation |
| Studio | Validate and export content manifests | Publication stays under the originating domain's policy |

See the [world clients](src/worlds/README.md) for controls and persistence. The [asset recovery guide](docs/asset-recovery.md) explains how to continue with the native client after a lost response.

## Verify a build

Place the [WRP repository](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) next to this checkout as `../WRP`. Protocol tests use its vectors. Connected tests additionally require the native binaries, Python fixtures and Chrome or Chromium.

```sh
pnpm verify:stack
```

`pnpm verify:stack` includes development and production browser tests, a two-player session and the build checks. For a shorter pass, `pnpm check` runs unit tests, checks TypeScript, builds the site and verifies the SHA-256 and CycloneDX inventories, direct routes and bundle limits. The [joint test procedure](docs/verification.md) covers custom binary paths, browser selection and evidence.

## Source map

| Path | Owns |
| --- | --- |
| [src/shell](src/shell/) | Navigation, metadata, world directory and account entry |
| [src/worlds](src/worlds/), [src/content](src/content/) | Interactive clients, simulation, rendering and authoring |
| [src/protocol](src/protocol/), [src/security](src/security/) | Companion contracts, origin policy and recovery checks |
| [src/social](src/social/), [src/assets](src/assets/) | Domain-specific browser workflows |
| [tests](tests/), [tools](tools/) | Browser and integration acceptance, static output and verification |
| [public](public/), [deploy](deploy/) | Site identity and HTTPS host configuration |
| [labs](labs/) | Isolated observation and replay fixtures, excluded from the web build |

## Host the portal

The target origin is `https://openwrp.space`. Deploy the exact verified `dist/` directory on Cloudflare Pages or Caddy using the [hosting guide](docs/deploy-openwrp-space.md). A local build does not establish DNS or public availability. Users can run the web client on another origin with a correspondingly configured companion.

The [architecture guide](docs/architecture.md) describes the trust boundary. Wire contracts belong in WRP. Follow [AGENTS.md](AGENTS.md) when changing adapters. This project uses the [Apache License 2.0](LICENSE). Third-party dependencies retain their respective licenses.
