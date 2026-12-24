# WRP 官方门户

[English](README.md) · [协议与 Rust 框架](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) · [联合验证](docs/verification.md) · [网站部署](docs/deploy-openwrp-space.md)

WRP Platform 是一个可替换的 Web 客户端。你可以直接试玩三种世界，生成并导出一座岛屿，也可以通过本机 Rust 伴随程序连接自己选择的节点。关闭网页后，节点和独立客户端仍能运行。账户、权限、资产及共享状态由对应的域维护。

**发布状态。**[受控预览 0.1.0-alpha.13](https://github.com/Chaos-Observer/WRP/releases/tag/wrp-preview-v0.1.0-alpha.13) 已提供 Windows x64、Linux x64 和 Linux ARM64 下载。16 个托管文件已通过独立的归档、摘要与 GitHub 构建来源核验。应用程序尚未签名。浏览器体验使用合成数据。本 alpha 尚未提供公网联邦、生产密钥托管或端到端加密消息。

## 使用已发布的体验包

1. 在[发布页](https://github.com/Chaos-Observer/WRP/releases/tag/wrp-preview-v0.1.0-alpha.13)选择对应系统的组合 ZIP，其中包含网页和 Rust 程序。名称带 `-native` 的版本只包含原生程序。
2. 按照[核验流程](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/current/release-design/artifact-procedure.md#verify-the-hosted-release-before-running-it)检查文件和构建来源，再解压到新目录。
3. Windows 双击 `Suite.cmd`。Linux 在解压目录执行 `./bin/wrp-trial suite`。打开终端显示的本机地址，在两个标签页选择不同探索者，按回车结束试验。

门户下载页可以在本机计算所选 ZIP 的 SHA-256，不会上传或执行文件。发布包内的网页绑定发布记录中的固定版本，可能早于当前网站源码。

## 从源码构建组合试验

从 `WRP-Platform` 仓库根目录执行以下命令，从并列仓库构建 Rust 试验程序和静态门户。试验会在一台电脑上启动五组相互隔离的服务。两个浏览器标签可以体验三种环境、转交实验合金并使用合成社区功能。最长运行 30 分钟，结束时清理临时身份。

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

在两个标签页打开终端显示的本机地址，选择不同探索者。按回车停止。只体验赫利俄斯时将 `suite` 换成 `play`。用 `wrp-trial.exe check --report ..\result.json` 检查单机故障恢复。账户页可以在内存中读取该 JSON，不会上传报告。

启动器要求 `wrp-local-suite/2`。探索者一可发行实验合金。双方使用各自登记的设备查询、转移和预留自己的持仓。资产域的授权与环礁调查相互隔离。

这验证的是一台设备上的多个副本进程，不代表公网可达、独立运营者或零配置全球联邦。不要向公网暴露本地试验，也不要使用真实账户、资产或私人消息。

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
| 账户资产 | 查看设备权限、分页盘点和复核文件 | 发行、转交、预留、释放和跨设备只读复核 |
| 创作空间 | 校验并导出内容清单 | 发布权限由目标域决定 |

[世界客户端](src/worlds/README.md)说明操作方式和存档边界。[资产恢复指南](docs/asset-recovery.md)说明怎样在门户关闭后用原生客户端查回交易结果。

## 验证与部署

把 WRP 源码放在同级的 `../WRP`，按[联合验证](docs/verification.md)准备原生程序，再运行 `pnpm verify:stack`。完整栈验证包括开发与生产浏览器测试、双人海岸任务和五服务联合试验。`pnpm check` 运行类型、单元测试、构建、路由、文件摘要和资源体积检查。

目标域名为 `openwrp.space`。通过[部署指南](docs/deploy-openwrp-space.md)将验证过的 `dist/` 部署到 Cloudflare Pages 或 Caddy。目前域名没有 apex A 或 AAAA 记录，尚未证明公网 HTTPS 可用。

## 工程导航

[门户外壳](src/shell/)负责目录与导航。[世界](src/worlds/)、[社交](src/social/)、[资产](src/assets/)和[创作](src/content/)负责交互。[协议适配](src/protocol/)及[浏览器安全](src/security/)限制本机访问。验证由 [tests](tests/) 和 [tools](tools/) 组织，[labs](labs/) 与站点构建隔离。维护约束见[架构](docs/architecture.md)与 [AGENTS.md](AGENTS.md)。

项目自有代码和文档采用 [Apache License 2.0](LICENSE)，第三方依赖保留各自的授权。
