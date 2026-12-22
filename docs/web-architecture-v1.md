# WRP Platform Web architecture baseline

## Why this stack

The browser product uses React 19, TypeScript strict mode, Vite, React Router, TanStack Query and Zod. Three.js is isolated to the world route and loaded only when requested. This provides a small static shell for discovery and account workflows, strong API boundary typing, asynchronous cache and retry control, and an optional 3D renderer. The current first-party site is a client-rendered application. Static documentation or public world summaries may be generated separately for search discovery after their node-sourced provenance contract is defined.

The initial interaction supports WebGL with a 2D interface fallback. WebGPU can be evaluated as an enhancement once browser support, asset budgets and accessible fallbacks are tested. WebGPU is never required for WRP protocol access. The interface honors reduced motion and caps renderer pixel ratio to reduce GPU use.

Dependencies are pinned by `pnpm-lock.yaml`. The esbuild package is the only currently approved dependency build script. Update dependencies through review, rebuild the lockfile, run vulnerability and license checks, and verify the artifact from a clean installation before public release. Google Fonts are not fetched at runtime. System fallback fonts preserve private and offline operation.

## Application layers

1. The shell owns navigation, account-independent public routes, error boundaries and accessible global controls.
2. Product modules own discovery, account, community, messaging, creator and world interactions.
3. Typed clients own transport, version negotiation, request identifiers, authentication renewal and response validation.
4. Renderer adapters receive scoped projections. Only explicit action handlers may submit operations through node clients.
5. Independent WRP nodes own identity, community, message relay, asset and world state according to each selected runtime profile.

The alpha portal accepts an explicitly selected loopback companion and keeps its short-lived capability in memory. Rust authenticates the configured host or registered replicas over QUIC. The following direct endpoint workflow is a future profile. A node endpoint describes its supported protocol versions, identity, capabilities, limits, content policy and transport. The client pins the observed operator identity after user review. It cannot silently choose a replacement endpoint or treat a failed call as permission to retry a state-changing request under a new identity.

## API client contract

For future direct web access, define a versioned HTTPS API with a discovery document and OpenAPI contract. Validate all request and response payloads at runtime with generated Zod schemas or equivalent generated validators. Reserve WebTransport and HTTP/3 for negotiated node profiles. Use authenticated WebSocket over TLS as a browser fallback where needed. Both transports carry the same signed operation envelope, stable operation identifier and authority-scope revision.

Every state-changing response has one of four outcomes: committed with a verifiable decision, rejected with a typed reason, pending at the named authority, or unknown because the client cannot prove either completion or rejection. Retry uses the identical operation key and payload. A stale revision requires refresh and a user-visible new intent. Authentication, authorization, operation commitment and response transport status remain separate facts.

Route modules may read public immutable records without login. User data is requested only after explicit endpoint selection and the minimum required capability is granted. No long-lived private keys or bearer credentials are stored in localStorage, URLs, analytics, referrers, or logs. Origin-wide cookies are not sent to untrusted node hosts. Credential handling is an independent reviewed module.

## Content and rendering safety

Creator content is data. The platform origin never executes creator JavaScript or shaders. Content references include immutable digests, declared media types, byte limits, compatibility profiles and origin policy. Geometry and images use typed parsers and bounded decompression. If a future runtime supports behavior scripts, they execute in a separate origin or sandbox with a capability manifest and CPU, memory, network and time limits.

Three.js rendering is not authority. Rendered locations can be cosmetic predictions. Interactions that affect inventory, mission completion, access or world economy require an authenticated intent and an observable runtime decision. Helios and Alpine start locally. The user may start a separate connected session. Local results never become shared assets by switching modes.

## Accessibility, performance and resilience

- Keep headings, focus order and action labels semantic. The critical world task remains operable with keyboard and text.
- Offer reduced motion and avoid animation that communicates transaction completion.
- Load the world renderer asynchronously and cap the device pixel ratio. Provide a text or 2D task view if WebGL initialization fails.
- Fetch region packages by bounded manifest and immutable content hash. Expose stale snapshots, offline drafts and unresolved writes explicitly.
- Cache only public immutable assets. Do not background-submit an offline intent whose prior decision is unknown.
- Measure cold load, JS transfer, time to task, frame-time percentiles, GPU memory, low-end mobile behavior, reconnect and unknown-operation recovery.

## First-release implementation status

[World clients](../src/worlds/README.md) separate live state from browser-only tasks. The searchable static directory does not query peers. Concept entries have no launch target. Helios and Alpine share a lazily loaded 3D view and a playable map. Pelagos imports bounded Link checkpoints and exports an independent replay. Community, inbox and assets use separate local companions. The browser has no portable account vault, live federation or production messaging encryption.

Helios uses one foreground request at a time. An idle tab reads after 500 ms, active movement after 150 ms, and an unresolved write after 1 s. Consecutive projection failures back off from 500 ms to 16 s. Hiding the page clears movement and suspends new polling. Returning schedules a fresh read. An explicit original-key recovery can interrupt the wait without racing an in-flight read. A confirmed decision survives a failed follow-up snapshot.


## 资产原操作与离线交接

浏览器会话按资产域、主体和登记策略分开。变更请求先写入当前标签页，确认前不发起第二笔操作。相同标签页内另一个客户端修改记录后，过期的异步回复不能删除新记录。恢复查询使用独立读取编号和完整原操作。页面只在操作号、操作类型和后继版本都对应时接受成功回执。查询确认还需要历史重放标记。余额读取单独验证主体、物品、数量上界和当前连接内的版本单调性。

[复核文件](asset-recovery.md)在用户主动导出时才生成。文件中没有路由、口令、设备授权或决定。独立客户端使用自己的连接设置在线复核，只有成功的精确匹配才能导入其本地日志。浏览器切换设备时没有自动同步。

## 社交副本接入方案

浏览器只访问用户本机伴随程序。由 Rust 核验目标证书、域、主体、应用版本、授权摘要，向已登记目标并发发起只读探测。一次操作最多发送一次业务写入。网页禁用自动业务重试，断线后按原键查询，找不到时继续保留。严格区分单宿主与复制组的会话描述，跨策略禁止恢复旧操作。会话口令不写入存储。待确认数据仅限同标签页的合成测试信封。

验收使用两套浏览器上下文和独立客户端。覆盖同意、丢确认、主进程退出、刷新恢复、屏蔽、群撤权、关闭门户后原生查询。生产私信仍需设备身份、密钥管理、端到端加密和安全保留策略。
