# 双项目联合验证

从 WRP-Platform 根目录运行。相邻 WRP 目录提供核心代码、历史实验工件和 Three.js。验证器不使用远程账号，不启动定时任务，不更改现有演示数据。每次生成新的 reports/UTC时间 目录，包含输入摘要、各组日志、浏览器截图和 report.json。测试服务使用独立临时存档。

本轮环境为 Windows、Python 3.14.7、Node 24.24.0、Chrome、Playwright 1.62.1、cryptography 50.0.2、cbor2 6.3.0。QUIC 测试另需 aioquic 1.9.3。请让 Python 能导入这些库，Node 能解析 playwright。Paramiko 仅供另行运行的三机验证。版本列出用于复现，尚未建立跨平台发布依赖锁。

| 命令 | 范围 |
| --- | --- |
| `python -B tools/verify_workspace.py --quic` | 核心本地套件、平台、浏览器、两项 QUIC 和历史清单 |
| `python -B tools/verify_workspace.py --suite platform --quic` | 平台读取器、故障、双世界、星港、浏览器和快照路由 |
| `python -B tools/verify_workspace.py --suite core` | 核心验证器和清单，不添加可选 QUIC |
| `python -B tools/worlds.py --check` | 在临时配置中打开双浏览器测试，不允许与 --profile 混用 |
| `python -B tools/check_wheel.py artifacts/frame-fence/wrp_workshop-0.1.0a1-py3-none-any.whl` | 单独在 WRP 根目录运行，检查工坊安装、CLI、模块内容与源码 |

报告以进程退出码、所选源码输入是否变化、Markdown 本地相对链接和已有 SHA256SUMS 文件为准。摘要匹配只表示内容与本地记录相符，不证明外部来源。报告不涵盖远程机器、对抗审计、公网、全部历史 ZIP 内部文件或持续运行。报告目录默认不加入版本控制。发生失败先查对应日志，不能只以日志中的 PASS 文本判断。单独执行 universe.cjs 或 worlds.cjs 时，仅在设置 WRP_SCREENSHOTS 后保存截图。

[项目总览](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/project/overview.md) · [星港操作与三机复现](live/port.md) · [Live 故障实验](live/README.md)
