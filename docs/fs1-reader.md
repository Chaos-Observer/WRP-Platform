# FS1-R1 分段历史读取实验

[ArchiveReader](../integrations/fs1_reader.py) 为获准保留整个区域历史的测试运营方设计。数据来自相邻 WRP 仓库的固定复核包和四帧实验材料。文件摘要及 origin 记录在 [fs1-archive.json](../integrations/fs1-archive.json)。

~~~text
python -B tests/fs1_reader.py
~~~

联调先按文件摘要验证源包和材料，随后在临时目录运行两份独立 Node.js 核验器。读取器通过 IPv6 回环与双向 TLS 1.3 逐段拉取。每页只携带一个段的后缀和完整多数证明。浏览器原有 F2 观察实验仍单独运行。

## 视图 wrp.fs1.view/1

origin 固定应用组。config 和 start 标识当前 W2 段。position 是累计日志位置，不含封存标记。term 只在同一段内有序。新段尚无活动证书时 term 为字符串 0，此时状态来自上一个已验证快照。closed 是已结算帧数。上述长整数均用十进制字符串表示。entries、budget、owners、alive、revoked、pending 表示段内记录数、额度、物品归属、存活、撤权和待裁决数。pages 仅统计本次调用验证通过的响应数。

- 默认每次 refresh 最多取四页，允许配置一至十六页。达到上限后若末页是封存，返回 CATCHING_UP。下一轮继续从已落盘的位置拉取，不能把未追完的历史标为已同步。
- 读取活动段时返回 ADVANCED 或 UNCHANGED。两者只说明本次与来源的比较结果。来源仍可能落后于整个见证组。
- 读取中断返回 UNAVAILABLE，核验失败返回 UNVERIFIED。保留之前已提交的完整页。损坏的本地状态若无法重新验证，将抛出异常，调用方应停止展示该状态。
- 重启后首次 view 返回 CACHED 或 EMPTY。调用方可单独保存已封存的 floor 防止回到更早段。完整旧数据库和外部锚点同时回退仍无法自动识别。

本实验没有个人身份授权和隐私过滤。进入浏览器前需按读者身份限制可见内容，避免向普通账户下发整段他人指令。后续需要验证跨段的展示进度、丢失归档修复与多个独立服务节点切换。
