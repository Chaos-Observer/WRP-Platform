# 断线后的已确认视图

[读取适配器](../integrations/f2_reader.py)连接固定 F2 组，接收上一位置之后的日志和新多数证明。平台只在完整确认后向上层返回新的状态。协议校验和持久化由 WRP 核心提供。适配器通过 wrp.f2.view/1 输出 config、region、status 和 snapshot。snapshot 保持[离线 Web 回放](f2-replay.md)使用的字段，操作编号和任期使用十进制字符串。

| 状态 | 展示建议 |
| --- | --- |
| EMPTY | 没有本地历史，保留空视图 |
| CACHED | 已从本地恢复，显示最后确认的位置 |
| ADVANCED | 已确认新位置，更新任期和快照。相同历史根不得再次播放领取效果 |
| UNCHANGED | 此次响应有效，位置不变 |
| UNAVAILABLE | 未能取得响应，保留缓存并标明未同步 |
| UNVERIFIED | 无法核验对端或响应，保持旧视图并报告验证失败 |

读取失败时 snapshot 可能为空。存储本身损坏时抛出异常，调用者应停止展示该缓存。任何状态都不表明当前有权写入或数据一定最新。重新读取有效历史和初次执行动作需要分开处理。

## 本地复核

在相邻目录放置 WRP 和 WRP-Platform。使用 Python 3.14、cryptography 50、Node.js 24 和支持 IPv6 回环的操作系统。

~~~text
python tools/build_replay.py --check
python tests/reader.py
~~~

[联调测试](../tests/reader.py)使用[固定复核包和页面摘要](../integrations/f2-subscription.json)，还依赖 [F2 固定证据](../integrations/f2-lab.json)。服务端在 IPv6 回环上按次提供三机实验中的历史证书。客户端通过双向 TLS 拉取增量，重建全部十步，与现有离线 Web 页面的数据逐字段比较，另测重复请求、两次重启、不可用及过旧的来源和错误的对端证书摘要。既有离线页面继续独立使用。[本机实时观察](observation.md)通过只读网关展示新生成的签名世界状态。

下一阶段需要验证跨段恢复，并为涉及个人数据的浏览器接口提供身份及权限隔离。固定测试证据不充当生产信任根。
