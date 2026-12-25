# WRP Platform

[简体中文](README.zh-CN.md) · [Runtime and protocol](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) · [Verification](docs/verification.md) · [Deployment](docs/deploy-openwrp-space.md)

**An open web portal for worlds operated by their participants.** Explore four interactive environments in a browser, create a seeded island or connect a local Rust companion to a WRP node you choose. The `/console` route previews an account, node, domain, role and receipt workbench with example data. Identity, permissions, assets and shared state stay with the selected domains. Closing the portal leaves the nodes and independent clients running.

**Release status.** A combined download is not published yet. The download page stays unavailable until a controlled preview passes its build and provenance checks. Browser experiences use synthetic data. This alpha does not provide public federation, production key custody or end-to-end encrypted messaging.

## Run the local combined trial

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

## Platform workbench

Open `/console` for a static workbench preview. Its account, device, node, domain, role and activity data are examples. The connection buttons only update page state. They do not open QUIC sessions, validate an `EndpointDescriptor` or call account services. See the [platform workbench guide](docs/platform-console.md) for the preview boundary and the intended connection model.

The separate Helios, Alpine, Pelagos, asset and social examples exercise selected loopback companion profiles. They do not provide a complete account-administration portal, public IPv6 federation or global node discovery. Device keys and authoritative state remain with WRP nodes.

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
| Orionis orbital city | Explore a deterministic procedural orbital city and select sectors | No node-backed Orionis authority is wired in this preview yet. Items, AI and cross-region migration remain design targets. |
| Runtime workbench | Inspect static sample capabilities and connection intents | The current `/console` preview does not contact a node |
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
| [src/platform](src/platform/) | Static preview of the replaceable account, node, domain, governance and activity workbench |
| [src/worlds](src/worlds/), [src/content](src/content/) | Interactive clients, simulation, rendering and authoring |
| [src/protocol](src/protocol/), [src/security](src/security/) | Companion contracts, origin policy and recovery checks |
| [src/social](src/social/), [src/assets](src/assets/) | Domain-specific browser workflows |
| [tests](tests/), [tools](tools/) | Browser and integration acceptance, static output and verification |
| [public](public/), [deploy](deploy/) | Site identity and HTTPS host configuration |
| [labs](labs/) | Isolated observation and replay fixtures, excluded from the web build |

## Host the portal

The target origin is `https://openwrp.space`. Deploy the exact verified `dist/` directory on Cloudflare Pages or Caddy using the [hosting guide](docs/deploy-openwrp-space.md). A local build does not establish DNS or public availability. The domain currently has no apex A or AAAA record. Users can run the web client on another origin with a correspondingly configured companion.

The [architecture guide](docs/architecture.md) describes the trust boundary. Wire contracts belong in WRP. Follow [AGENTS.md](AGENTS.md) when changing adapters. This project uses the [Apache License 2.0](LICENSE). Third-party dependencies retain their respective licenses.
