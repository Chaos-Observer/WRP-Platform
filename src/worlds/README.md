# 世界客户端工程导航

[门户路由](../shell/App.tsx)只负责选择场景。目录里的名称可以变化，[目录 ID](../shell/catalog/worlds.ts)保持稳定。一个目录 ID 仅表示前端入口，不能用来识别宿主、证明参与者在线或恢复资产。

| 路径 | 本地可完成 | 需要节点的操作 | 关闭门户后 |
| --- | --- | --- | --- |
| [赫利俄斯前哨](helios/ConnectedWorld.tsx) `/world/helios` | 采集三份样本、建造信标 | 通过 `wrp-browser-companion` 加入单宿主或静态副本组，共享位置与资源 | 由独立 `wrp-world-client` 读节点投影。本地临时物品随页面消失 |
| [北岭气象站](alpine/ConnectedAlpine.tsx) `/world/alpine` | 依次校准仪器并回到起点 | 通过 `wrp-alpine-companion` 共同观测并向固定副本组上传 | 由 `wrp-alpine-client` 继续读取节点上的结果 |
| [沧海环礁](pelagos/PelagosExplorer.tsx) `/world/pelagos` | 生成岛屿、修复栖息地、导出调查，或导入经独立摘要复核的 Link 检查点 | 三机地形计算与副本放置在原生 WRP Link 内完成 | 导出的记录可交给 `wrp-pelagos replay` 重放。网页没有在线共同编辑 |

## 代码边界

- [PlayableWorld](PlayableWorld.tsx) 在本地任务与已选伴随客户端间切换。本地进度不会自动迁入节点。
- [shared/movement.ts](shared/movement.ts) 保存毫米坐标、移动步长、地形和距离定义。海岸与雪场分别定义任务。环礁采用独立的种子和检查点模型。
- [GroundViewport](shared/GroundViewport.tsx) 接收同一份玩家、队友和任务投影，提供 SVG 地图与延迟加载的三维场景。相机、人物和几何体单独管理。切换渲染器不调用业务客户端。
- [protocol](../protocol/) 中的客户端核对会话和回执。浏览器只连接本机数字回环地址，伴随程序选择已登记的远端节点。私钥留在 Rust 进程内。
- 门户处于隐藏状态时暂停海岸与雪场的例行读取。海岸清理方向键并恢复读取后再开放写入，失败时延长等待。明确请求的恢复优先于下一次例行读取。状态读取失败不能撤销已经确认的决定。

## 故障与验收

WebGL 初始化失败或运行中丢失上下文后，海岸和雪场可继续用方向键、WASD 或触屏控件在地图上完成任务。重试三维显示保留当前位置及任务进度。地图不会把未加入的用户画为角色。

节点写入结果不明时，在同一个标签页重新连接同一世界与主体，优先查询原操作。查询为空仍须保留原键。只有明确选择重试才可发回原字节。合成实验保存在会话存储中，关闭标签页可能丢失未决记录。该机制不提供设备迁移。

在门户仓库运行 `pnpm test`。真实浏览器与 Rust 进程的准备步骤在[联合验证](../../docs/verification.md)。关键回归见[目录与视图恢复](../../browser-tests/directory.spec.ts)、[海岸](../../browser-tests/connected-world.spec.ts)、[雪场](../../browser-tests/connected-alpine.spec.ts)和[环礁](../../browser-tests/pelagos.spec.ts)。
