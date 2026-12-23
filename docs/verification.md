# 门户与 Rust 节点联合验证

## 准备可重复的输入

并列检出 `WRP` 和 `WRP-Platform`。固定的核心版本见[验证工作流](../.github/workflows/verify-release.yml)。安装 Rust 1.89.0、Python 3.10+、Node.js 24 和 pnpm 11。以下命令从两个仓库的共同父目录执行，Python 建议使用独立虚拟环境。

```powershell
Set-Location WRP
python -m pip install ".[test]"
cargo +1.89.0 build --workspace --bins --locked
Set-Location ../WRP-Platform
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` 检查单元测试、TypeScript、生产构建、各条直达路由、站点元数据、入口体积和 SHA-256 清单。核心向量来自相邻仓库。源码变化后重新执行整个命令，避免旧产物绑定到新提交。

## 浏览器与节点

默认使用本机 Chrome。若使用 Playwright 自带的 Chromium，先执行 `node node_modules/@playwright/test/cli.js install chromium` 并设置 `$env:WRP_BROWSER = 'chromium'`。自定义 Rust 输出目录时将 `WRP_NODE_BIN_DIR` 设为包含全部原生程序的绝对路径。可用 `WRP_PYTHON` 指定安装了依赖的 Python 解释器。

```powershell
pnpm verify:stack
```

`pnpm verify:stack` 执行完整检查。只需重跑某个环节时可用 `pnpm test:browser`、`pnpm test:browser:production`、`pnpm verify:trial` 或 `pnpm verify:suite`。开发和生产预览依次使用本机 4180、4181 端口。测试会创建一次性凭据和合成数据。连接测试覆盖海岸、雪场、环礁账户区域、社交和资产的真实 QUIC 进程。环礁用两个设备账户分工采样和恢复，包含丢失确认、切换主节点、撤销设备及退出门户后独立重放。生产套件还检查直达路由、移动键盘操作、页面与资源 404 和内容安全策略。仅检查静态生产页面可运行 `pnpm test:browser:production tests/browser/production`。

查看[资产原操作交接](asset-recovery.md)中的预期结果。`connected-account-assets.spec.ts` 以独立读设备复核大于 JavaScript 安全整数的发行数量，在撤权和原密钥重新登记后拒绝旧会话，并对比浏览器、原生客户端的复核文件。测试故意丢弃确认，随后停止主节点，关闭门户与伴随程序，再由原生客户端复核余额。不要把会话口令、原始日志或交易导出文件附在公开问题中。

## 验收实际试用包

将 `WRP_NODE_BIN_DIR` 指向解压后的 `bin/`，`WRP_TRIAL_SITE` 指向同一包的 `web/`，再运行 `pnpm verify:trial`。在未设置这两个变量时使用相邻工作区的调试程序和本地 `dist/`。程序启动三副本和两套临时会话，验证桌面与手机宽度的浏览器看到相同状态，两位探索者分头采集后在信标旁交接材料。测试会丢弃一次交接响应，刷新后按原字节重试，检查材料守恒并完成建造。退出后检查试验目录已清理。此项使用单机回环。

再运行 `pnpm verify:suite` 检查 `wrp-local-suite/2` 的五组并行服务。独立的两个浏览器上下文分别选择探索者，验证十个角色与服务组合。验收覆盖入场、观测移动、环礁采样和恢复、设备权限、丢失转移回执后刷新并只读查回、十份合金守恒、关注前拒绝投递、邀请入群、页面重载后恢复及退出清理。演练不需要输入会话口令。使用固定合成信封，不转发真实消息。三个世界不共享物品权限。

## 可核查的报告

运行 Windows 体验包的 `Check.cmd`，或用 `bin/wrp-trial check --report ../result.json` 写入一个新文件。在门户的「连接节点」页选择该 JSON，即可在本地查看执行进度和未完成步骤。只接受不超过 8 KiB 的 `wrp-trial/1` 报告。页面无需上传或保存报告，清除后原文件仍在设备上。报告没有签名，只描述本机回环结果。

`pnpm verify:stack` 重新运行类型检查、单测、构建、清单、开发和生产浏览器测试、双人试玩，在 `artifacts/` 下保留各组退出码、前后文件摘要和用时。任何失败或输入变化都使报告失效。该报告只支持一台机器上浏览器与多个 Rust 进程的结论。

`python -B tools/verify_workspace.py --suite platform` 在 `reports/` 中生成独立的实验集成报告。使用 `--quic` 需要 Python 的 `aioquic` 包。仅在已配备固定输入包和摘要清单的工作区使用 `--archives`。实验资源不进入网站发布目录。公共网络验证见[部署步骤](deploy-openwrp-space.md)。
