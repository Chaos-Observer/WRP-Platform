# WRP Platform

[简体中文](README.zh-CN.md) · [Runtime and protocol](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) · [Verification](docs/verification.md) · [Deployment](docs/deploy-openwrp-space.md)

**An open web client for worlds operated by their participants.** Explore three interactive environments in a browser, create a seeded island or connect a local Rust companion to a WRP node you choose. Identity, permissions, assets and shared state stay with the selected domains. Closing the portal leaves the nodes and independent clients running.

**Release status.** [Controlled preview 0.1.0-alpha.13](https://github.com/Chaos-Observer/WRP/releases/tag/wrp-preview-v0.1.0-alpha.13) is available for Windows x64, Linux x64 and Linux ARM64. All 16 hosted files passed independent archive, checksum and GitHub build-provenance checks. The applications are unsigned. Browser experiences use synthetic data. This alpha does not provide public federation, production key custody or end-to-end encrypted messaging.

## Try the published preview

1. Choose the combined ZIP for your operating system from the [release page](https://github.com/Chaos-Observer/WRP/releases/tag/wrp-preview-v0.1.0-alpha.13). It contains both the web client and Rust programs. The `-native` variant contains the programs only.
2. Check the archive and its build provenance using the [verification procedure](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/current/release-design/artifact-procedure.md#verify-the-hosted-release-before-running-it), then extract to a fresh directory.
3. On Windows, open `Suite.cmd`. On Linux, run `./bin/wrp-trial suite` from the extracted directory. Open the printed loopback URL in two tabs and select different pilots. Press Enter in the terminal to stop.

The portal's download page also computes a selected ZIP's SHA-256 locally. It neither uploads nor executes that file. The published kit embeds the exact portal revision recorded in the release, which can precede this website's source revision.

## Build the local combined trial

From the WRP-Platform repository root, build the Rust trial and static portal from the sibling repositories. This runs five isolated service groups on one computer. Two browser tabs can explore three environments, transfer experimental alloy and use synthetic community features. The trial lasts up to 30 minutes and clears its temporary identities when stopped.

```powershell
Set-Location ../WRP
cargo +1.89.0 build --workspace --bins --locked
Set-Location ../WRP-Platform
pnpm install --frozen-lockfile
pnpm build
pnpm release:manifest
Set-Location ../WRP
.\target\debug\wrp-trial.exe suite ..\WRP-Platform\dist
```

Open the printed loopback URL in two tabs and choose different pilots. Press Enter in the terminal to stop the trial. For a shorter Helios-only session, replace `suite` with `play`. Run `wrp-trial.exe check --report ..\result.json` for a single-machine crash-recovery check. The account page can inspect that JSON in memory without uploading it.

The launcher requires `wrp-local-suite/2`. Pilot one may issue test alloy. Each pilot can transfer and reserve their own holdings. Permissions and inventory belong to the account asset group and do not carry over to another world.

This demonstrates multiple replicated processes on one host. It does not demonstrate public Internet reachability, independent operators or zero-configuration global federation. Do not expose the loopback service to the Internet or use real accounts, assets or private messages.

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
| Account assets | Inspect device permissions, holdings and pending operations | Issue, transfer, reserve and verify a previous device’s receipt |
| Studio | Validate and export content manifests | Publication stays under the originating domain's policy |

See the [world clients](src/worlds/README.md) for controls and persistence. The [asset recovery guide](docs/asset-recovery.md) explains how to continue with the native client after a lost response.

## Verify a build

Place the [WRP repository](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) next to this checkout as `../WRP`. Protocol tests use its vectors. Connected tests additionally require the native binaries, Python fixtures and Chrome or Chromium.

```sh
pnpm verify:stack
```

`pnpm verify:stack` runs development and production browser tests, a two-player Helios mission, a five-service session and the build checks. For a shorter pass, `pnpm check` runs unit tests, checks TypeScript, builds the site and verifies the SHA-256 and CycloneDX inventories, direct routes and bundle limits. The [joint test procedure](docs/verification.md) covers custom binary paths, browser selection and evidence.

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

The target origin is `https://openwrp.space`. Deploy the exact verified `dist/` directory on Cloudflare Pages or Caddy using the [hosting guide](docs/deploy-openwrp-space.md). A local build does not establish DNS or public availability. The domain currently has no apex A or AAAA record. Users can run the web client on another origin with a correspondingly configured companion.

The [architecture guide](docs/architecture.md) describes the trust boundary. Wire contracts belong in WRP. Follow [AGENTS.md](AGENTS.md) when changing adapters. This project uses the [Apache License 2.0](LICENSE). Third-party dependencies retain their respective licenses.
