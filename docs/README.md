# Portal handbook

| Task | Guide |
| --- | --- |
| Run a local preview | [Quick start](../README.md) · [中文](../README.zh-CN.md) |
| Modify routes, domain adapters or the companion boundary | [Architecture](architecture.md) |
| Understand controls, offline play and persistence | [World clients](../src/worlds/README.md) |
| Resolve an asset transfer after a lost reply | [Asset recovery](asset-recovery.md) |
| Reproduce unit, browser and native checks | [Joint verification](verification.md) |
| Prepare HTTPS, check the deployed bytes or roll back | [Deploy openwrp.space](deploy-openwrp-space.md) |

The independent [WRP runtime](https://github.com/Chaos-Observer/WRP/tree/wrp-v1-alpha) owns authentication, admission and durable state. The browser manages views and user intent.

For the cross-repository ownership map, cleanup record, release boundary and
remaining blockers, see the WRP [repository audit](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/current/architecture/repository-audit-20261225.md).
