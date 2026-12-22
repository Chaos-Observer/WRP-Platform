# WRP Platform

## 从 WRP Link 进入 3D 环礁

在「连接节点」页下载 [WRP Link alpha.2](https://github.com/Chaos-Observer/WRP/releases/tag/wrp-link-v0.1.0-alpha.2)。未签名预发布仅供合成数据试验。两台设备运行 Worker，第三台运行 Survey。邀请码只在原生客户端中交换。

完成后打开「世界目录 → 沧海环礁 → 载入 WRP Link 三机调查」。选择任一节点保存的 `checkpoint.json`，另从可信渠道取得发起者 `WRP_RECOVERED` 行中 `sha256=` 后的 64 位摘要。载入后北部泻湖已恢复，可继续调查并保存 `survey.json`。关闭门户后，使用独立的 `wrp-pelagos replay 种子` 从标准输入读取调查记录。

页面加载后可断网核验。浏览器最多读取 16 KiB，独立重建地形与操作，逐字节匹配原生客户端输出。失败和取消均保留原进度。摘要不证明节点身份、存储期限或多数派确认。浏览器测试使用本机三个独立进程生成的合成样本，跨设备结果见 [WRP 实测记录](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/experiments/wrp-link/three-host-alpha2.json)。

## TypeScript Web application

The first-party application shell lives in [`src/shell/App.tsx`](src/shell/App.tsx). It includes public discovery, a clearly marked world directory preview, identity-node connection UI, community and inbox connections to a user-owned Rust social companion, creator space, and a separate lazily loaded [interactive Helios scene](src/worlds/PlayableWorld.tsx). It is a product foundation and local 3D interaction prototype. It does not yet connect identity or runtime state to a production node.

Install and verify with Node.js 24 and pnpm 11.

```powershell
pnpm install
pnpm build
pnpm test
pnpm dev
```

See the [Web architecture baseline](docs/web-architecture-v1.md) and [Web product plan](docs/web-product.md) for node authority, API, transport, security and release boundaries.

WRP-Platform 仅是 WRP 的官方门户。运行服务、状态、身份、权限、见证与代理调度归属去中心化的 WRP 网络。

[项目总览与交付清单](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/project/overview.md) · [本地联合验证](docs/verification.md)

[WRP Worlds](docs/live/port.md) - [Launch](WRP-Worlds.cmd) the two-account transfer and remote witness lab.

[WRP Live](docs/live/README.md) - Run the local interactive FS1 experiment with [WRP-Live.cmd](WRP-Live.cmd).

**官方门户可连接用户选择的独立节点。** 在 WRP 根目录启动 `python -B -m wrp_runtime --profile 本机私有目录`，再在本仓库运行 `python -B tools/worlds.py --node http://127.0.0.1:端口 --open`。本机实验使用节点输出的端口。独立门户不依赖相邻源码。原有一键启动保留为联合演示模式。

[运行边界](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/v0.6/decentralization.md) · [门户架构](docs/architecture.md) · [Web 体验](docs/web-product.md)

The [offline F2 replay](web/index.html) is the first read-only browser experiment. It shows ten certificate snapshots from a three-machine run, with actor filters, ownership, revocation and majority details. See [reproduction and trust boundaries](docs/f2-replay.md). It does not yet provide a deployable platform, global federation, a production identity service, public-network reliability, or a security-reviewed implementation.

The upstream WRP project is a valuable implementation and design source. Its existing crates and experiments should be assessed by capability, license, protocol version, conformance evidence, operational maturity, and security boundary before any component is adopted. A passing upstream test suite is evidence for that upstream revision, not proof of platform-wide guarantees.

The [resumable reader](docs/f2-reader.md) is a lab adapter for verified F2 updates. Its local IPv6 test compares incremental results with every offline Web snapshot.

The [local observation lab](docs/observation.md) runs three witness stores and a read-only IPv6 browser gateway. Run `python -B tools/observe.py` with the adjacent pinned WRP kit, then open the printed loopback URL. Only public test data is supported.

## Current Rust connections

The Helios page connects through `wrp-browser-companion` to an explicit single-host or static trusted-CFT world. Community and inbox pages connect through the separate `wrp-social-companion` to the user's chosen social host. Relationship consent, blocks, room membership, private mailbox pages and original-operation recovery are executable alpha flows. The portal holds no authority database or private identity key.

Social messaging currently supports fixed synthetic test envelopes in this UI. Mature end-to-end encryption, delivery receipts, social replication, federation and production account recovery remain incomplete. The localhost browser connection is separate from the Rust companion's configured IPv6/IPv4 QUIC destination. See the [social operator guide](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/project/rust-social-service-operator-guide.md) and [browser contract](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/project/rust-social-browser-design.md).


## License

Platform-authored code and documentation use Apache License 2.0. Dependencies retain their own licenses. See [`LICENSE`](LICENSE).

## FS1-R3 本机切换状态

[运行状态读取器](integrations/fs1_handoff.py)从本机协调日志产生只读视图。PENDING 表示必须先完成恢复，completed 始终为上一次完成的游标。IDLE 表示没有待恢复载荷。该接口不判断网络和归档健康。安装含 SealJournal 的 R3 wheel 后运行 `python tests/fs1_handoff.py` 即可[验证](tests/fs1_handoff.py)。

## 归档复核实验

[离线对照页](web/cost.html)展示 FS1-R12 在 1 到 128 个封存段上的实测结果。点击段数切换，展开样本查看七轮耗时。[浏览器测试](tests/cost.cjs)使用 Playwright 和 Chrome 验证桌面及手机宽度。页面展示固定实验记录。

### Checked replica routing candidate

The Rust world companion can use an operator-configured replica_group with a pinned policy and endpoint list. It checks the enrolled actor before every forwarded action and selects a quorum-readable replica using read-only probes. Writes are sent once, and unknown outcomes retain their original key. The connected-world browser test now stops a replica leader after a lost gather acknowledgement and attempts recovery through the unchanged companion. Final results and scope must be read from the next source-bound evidence report. See [the client contract](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/project/rust-world-client-routing.md). This does not add social replication, stable accounts, public discovery or WAN acceptance.
