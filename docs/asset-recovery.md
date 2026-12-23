# 退出门户后核对资产操作

仅用于静态登记的测试副本组和合成交易。转账响应丢失后，先保留原操作号和请求。为同一笔交易改用新编号可能造成重复转账。

## 选择对应服务

| 资产服务 | 启动伴随程序 | 复核文件剖面 | 查询方式 |
| --- | --- | --- | --- |
| 已登记的账户设备 | `wrp-asset-companion --account-assets DEVICE.json ORIGIN` | `wrp-account-asset-recovery/1` | `Lookup` 核对原账户、设备授权和操作 |
| 静态合成主体 | `wrp-asset-companion CONFIG.json ORIGIN` | `wrp-asset-recovery/1` | `LookupIntent` 核对原请求 |

`ORIGIN` 是网页的精确来源，例如 `http://127.0.0.1:4181`。门户按伴随程序声明的服务剖面连接。组合试玩使用第一种服务。试验终止后临时副本组会清除，文件无法单独还原资产。

## 在页面上继续

1. 进入「个人资产实验室」，用同一主体连接原副本组。刷新后在原标签页重新连接可以读回待确认请求。
2. 点击「查询原资产操作」。伴随程序按上表选择只读命令，用新的帧编号查询完整原件，不会自动重送。
3. 确认成功后重新读取余额。如显示未找到，原写入仍可能在途。只有在确定需要再次尝试且仍希望执行这笔交易时才使用「按原字节重试资产操作」。
4. 离开前可点击「导出原操作复核文件」。关闭标签页可能丢失会话记录。导出文件包含主体、资产域、登记策略和交易内容，请保存在私有目录。文件没有签名，不授予资产权限。

## 在另一台获准设备复核

在个人资产实验室连接同一资产域、同一账户的当前读设备。展开「只读复核其他设备的操作」，选择至多 8192 字节的账户资产原件。验证通过后显示历史决定版本，当前余额另行读取。只有原标签页留存的待确认记录可以请求显式重试，原设备授权发生变化时重试按钮禁用。撤销后用相同密钥重新登记，也要重新启动伴随程序。

关闭门户后，用原生客户端核验同一份文件。下例采用支持标准输入重定向的 shell。

```sh
wrp-account-assets-client DEVICE.json --journal PRIVATE.sqlite --recover-file < wrp-account-asset-recovery.json
```

`Confirmed` 需要完整原件和重放决定匹配。`Unconfirmed` 表示尚未查到，保留原件再查。拒绝、冲突、超时或无多数派均无法证明已付款。读设备无需持有旧设备的私钥。浏览器文件和本机日志包含交易内容，均应私下保管。

## 静态主体的独立客户端

准备自己的 `CONFIG.json`、本机证书和私钥，配置原主体、资产域、登记策略和可信节点。门户和伴随程序可以关闭。下载的 JSON 不能提供或替换这些设置。请使用支持此扩展的原生客户端和服务，先用 `wrp-asset-client --help` 检查是否列出下列用法。

在命令提示符或支持标准输入重定向的 shell 中运行。SQLite 日志和复核文件均为未加密的本地数据。

```sh
wrp-asset-client CONFIG.json --journal PRIVATE.sqlite --recover-file < wrp-asset-recovery.json
```

| 观察到的结果 | 怎样处理 |
| --- | --- |
| `Found` 含匹配的操作号、后继版本、动作结果和重放标记 | 本次多数派读取确认了历史决定。原件与决定一次性写入本地日志。可以重新读取当前余额 |
| `Found` 为 `null` | 保留原件，稍后只读复查。导入不会据此创建可重送的交易 |
| `KeyConflict` 或本机日志冲突 | 操作号与内容不一致，停止并核对来源 |
| `Invalid` 或不支持完整原件查询 | 核对客户端和节点版本。旧式按号查询不足以确认原文 |
| 无多数派、连接或登记校验失败 | 恢复原有可信连接后再次使用同一文件。勿按猜测改号补发 |

原生导入只读访问网络。对已确认的同一条本机日志执行 `Recover` 或 `Resend` 时也只发查询。浏览器和原生客户端各自保管记录，原生复核不会替另一个标签页清除待确认状态。

[账户资产与伴随接口](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/specs/assets/account/messages.schema.json) · [静态主体 JSON 结构](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/specs/assets/recovery.schema.json) · [跨实现样例](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/specs/assets/recovery-vectors.json) · [本机联合验证](verification.md)
