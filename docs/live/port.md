# 星港 · 双世界参考应用

独立模式请先启动 WRP 的 WRP-Node.cmd，门户运行 `python -B tools/worlds.py --node http://127.0.0.1:端口 --open`。端口由节点输出。联合演示模式会在退出时一并结束它启动的子进程。

[运行设计](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/v0.6/federated-worlds.md) · [桌面实测](port-desktop.png) · [窄屏实测](port-mobile.png)

在 Windows 双击 WRP-Worlds.cmd。服务只绑定 127.0.0.1。当前账户库及两个区域库位于 %LOCALAPPDATA%/WRP-Live/federation1。旧版 WRP Live 存档保持独立。关闭窗口后可重新启动。同一存档请使用单个服务进程。Windows 使用 DPAPI 保护密钥材料，其余系统要求私有目录。服务端托管签名密钥。口令用 scrypt 派生验证值。会话在本机浏览器标签页有效，12 小时过期。

1. 建立账户，在另一个独立浏览器上下文创建第二个账户。两个账户选择相同资源并分别登记，再由其中一人结算。先注册的账户在第一帧有优先权。实验共三席，每个世界最多结算 20 帧。
2. 持有人点击物品移至对方世界，再切换世界。原地保留采集历史，库存随保管地变化。世界切换互不影响。每件物品保留发行地和序号，同名物品可能由两个世界分别发行。
3. 授权一次代理后，服务每 12 秒检查一次。存在空闲资源且该账户没有手工申请时，代理提交并结算。其余人的待处理申请会同时结算。关闭服务暂停调度。点击撤销可阻止未来执行。
4. 导出的 CBOR 在平台目录执行 python -B tools/verify_room.py 文件路径可重放采集帧。导出不含跨库转移证明。

本机运行 python -B tests/federation.py 覆盖登录退出、独立区域并发、双重锁定拒绝、入库后中断、重启恢复、四次往返及授权撤销。python -B tools/worlds.py --check 使用 Node、Playwright 和 Chrome 在临时库验证双用户操作。添加 --remote USER_A@HOST_A SHA256:PIN_A USER_B@HOST_B SHA256:PIN_B 后，交互输入凭据，并在两台已授权 Linux 主机部署临时 Python 见证。省略 --check 可手动操作。远端实验使用一次性配置，结束时清理。需 Python、cryptography，远端模式另需本机 Paramiko。

本轮三机使用局域网 IPv4 SSH。Chrome 两个独立上下文分别以 1280 和 360 像素宽度完成采集、迁移、视角隔离、代理自动结算和退出。三机运行使用独立的见证目录。远端仅参与采集帧，迁移仍由WRP 节点的两个区域数据库执行。不会将本次证据外推为公网可达性或异地容灾保证。
