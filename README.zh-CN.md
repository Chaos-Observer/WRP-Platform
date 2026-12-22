# WRP 官方门户

[English](README.md) · [协议与 Rust 框架](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) · [联合验证](docs/verification.md) · [网站部署](docs/deploy-openwrp-space.md)

WRP Platform 是一个可替换的 Web 客户端。你可以直接试玩三种世界，生成并导出一座岛屿，也可以通过本机 Rust 伴随程序连接自己选择的节点。关闭网页后，节点和独立客户端仍能运行。账户、权限、资产及共享状态由对应的域维护。

**0.1.0-alpha.5 受控预览版**仅用于合成数据。静态目录不显示实时在线人数。公开联邦、生产密钥托管和生产级端到端加密通信仍待验证。

## 直接试玩组合包

通过可信渠道核对组合包 ZIP 摘要，解压后在 Windows 双击 `Suite.cmd`，Linux 运行 `./bin/wrp-trial suite`。同一台机器启动五组三副本服务，两人可在海岸、雪山和环礁之间切换，转交实验合金，验证关注同意、消息收取与房间邀请。身份和进度仅在本轮保留，最长 30 分钟。

只体验海岸世界时，在 Windows 双击 `Play.cmd`，Linux 运行 `./bin/wrp-trial play`。用两个标签打开终端显示的本机地址，选择不同探索者并加入同一前哨。分头采集后在信标旁交接材料，由一位探索者建造。关闭页面后副本继续运行，按回车停止并清理临时数据。试用无需安装开发工具。

用 `Check.cmd` 或 `./bin/wrp-trial check --report ../result.json` 验证本机故障恢复。在「连接节点」页选择生成的 JSON，可以离线查看结果。页面不上传报告。

## 从源码运行

安装 Node.js 24、pnpm 11。在仓库根执行以下命令，打开 Vite 输出的本机地址。试玩无需账户。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

| 入口 | 浏览器体验 | 接入节点后 |
| --- | --- | --- |
| 赫利俄斯前哨 | 采样、返回并建造信标 | 共享位置、交接样本、建造信标 |
| 北岭气象站 | 校准仪器并回到基站 | 共同观测并恢复未确认的上传 |
| 沧海环礁 | 生成岛屿、修复栖息地、导出调查 | 用已登记设备共同调查、找回未决操作、导出已确认记录 |
| 社区与消息 | 查看连接要求 | 按同意、拉黑和房间权限访问消息 |
| 资产 | 复核当前会话的待确认操作 | 转账、预留、查询原操作 |
| 创作空间 | 校验并导出内容清单 | 发布权限由目标域决定 |

[世界客户端](src/worlds/README.md)说明操作方式和存档边界。[资产恢复指南](docs/asset-recovery.md)说明怎样在门户关闭后用原生客户端查回交易结果。

## 验证与部署

把 WRP 源码放在同级的 `../WRP`，按[联合验证](docs/verification.md)准备原生程序，再运行 `pnpm verify:stack`。仅检查类型、单元测试、构建、路由、文件摘要和资源体积时可运行 `pnpm check`。

目标域名为 `openwrp.space`。通过[部署指南](docs/deploy-openwrp-space.md)将验证过的 `dist/` 部署到 Cloudflare Pages 或 Caddy。公网可用性以外网 HTTPS 验证结果为准。

## 工程导航

[门户外壳](src/shell/)负责目录与导航。[世界](src/worlds/)、[社交](src/social/)、[资产](src/assets/)和[创作](src/content/)负责交互。[协议适配](src/protocol/)及[浏览器安全](src/security/)限制本机访问。验证由 [tests](tests/) 和 [tools](tools/) 组织，[labs](labs/) 与站点构建隔离。维护约束见[架构](docs/architecture.md)与 [AGENTS.md](AGENTS.md)。

项目自有代码和文档采用 [Apache License 2.0](LICENSE)，第三方依赖保留各自的授权。
