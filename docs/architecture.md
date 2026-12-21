# 官方门户架构

WRP-Platform 是可替换的 Web 客户端。它负责呈现、交互、导航和向选定节点转发请求。用户、社区、资产、身份、AI 任务和世界数据均由 WRP 运行网络承载。官方入口的排序与推荐只影响该入口。第三方可以独立实现门户、原生客户端或自动化工具。

星港的 --node 模式只向指定回环地址转发请求。连接失败显示错误，禁止自动写入另一个世界。现有本机转发过程仍能看到凭据，生产客户端应让主体直接授权节点。tools/live.py 等旧实验入口仅用于验证运行行为。正式运行边界见 [WRP](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/v0.6/decentralization.md)。

门户更换验收使用 `python -B tests/portal_independence.py`，涵盖直接注册、两门户共享服务、关闭两个入口、节点继续执行、重启与替代入口接入。
