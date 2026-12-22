# Runtime and client boundary

The portal is a replaceable client and catalog. A selected node remains the authority for identity, permissions, writes and durable state. The same native client can operate after a browser closes.

The current release uses Rust QUIC for node communication and tightly scoped native companions for browser sessions. The Caddy deployment applies an explicit Content Security Policy and isolates local browser calls. A loopback bridge never becomes a domain host. Its configuration pins one WRP service, identity, origin and capability before accepting requests.

The packaged portal can work without runtime nodes, global discovery or public IPv6. A local fixture is useful for interface verification. It does not establish global reachability, multi-operator trust or production security.

See the [first distributed design](https://github.com/Chaos-Observer/WRP/blob/wrp-v1-alpha/docs/current/first-distributed-design.md) and [deployment guide](deploy-openwrp-space.md).
