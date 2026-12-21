# Repository boundaries

WRP owns the decentralized runtime contracts, reference nodes, identity, communication, assets, agents, hosting and governance protocols. Independent operators choose their own implementations and trust policies.

WRP-Platform is the official portal. It provides UI, discovery views, client adapters, documentation and client integration tests. No service requires approval, a login or a live connection from this portal. Legacy lab launchers support local testing.

## Integration policy

1. Pin each adopted upstream source to a full commit hash until signed, immutable protocol releases exist.
2. Keep a platform integration manifest that records repository URL, commit, protocol profile, fixtures, local patches, and known deviations.
3. Prefer published crates or release artifacts once they exist. Avoid vendoring an entire repository or adding a moving Git branch dependency.
4. Keep local patches small, documented, tested against upstream fixtures, and upstreamable where appropriate.
5. Do not assume code reuse implies protocol conformance, security review, production readiness, or license compatibility. Review each crate and dependency separately.
6. Run upstream tests for the pinned revision, platform adapter tests, and cross-implementation vectors. Report these evidence levels separately.
7. Changes to normative protocol semantics belong in WRP. Product policy, UX, deployment, and service composition belong here unless they create a wire-level interoperability requirement.

## Adoption review for the existing WRP implementation

The upstream repository contains substantial Rust work around deterministic state, checkpoints, regions, authority transitions, networking experiments, SDKs, and examples. Review components individually against these questions before adoption:

- What exact capability and protocol profile does the component implement?
- Is its behavior covered by a versioned normative specification and portable fixtures?
- What failures, attacker powers, and trust assumptions are covered?
- Does its license and dependency tree fit the platform distribution model?
- Can it be integrated behind a stable adapter without making a single implementation authoritative by convention?
- What is the migration, upgrade, and data-recovery story?

The upstream README also lists unimplemented or unverified areas, including public-network discovery and relay behavior. Preserve those caveats when describing platform capabilities.
