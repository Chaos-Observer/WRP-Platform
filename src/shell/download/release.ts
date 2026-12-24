import type { Release } from './catalog'

// Published bytes and all 16 provenance subjects checked with WRP's audit_github.py on 2026-12-24.
export const published: Release | null = {
  version: '0.1.0-alpha.13',
  core: '3b25a1cedb797ed21e9cd586e2123f0ab033d5d3',
  portal: '8d76a98cbc16f9958479c36aa39a4b609a1007fc',
  archives: {
    'win-x64': { bytes: 82770901, sha256: '3a6a515c9438cc87ec67a49d4b9abe6d3f9789b80b191f0f78f65eadfec74edc' },
    'linux-x64': { bytes: 90839085, sha256: 'c16f143ba358f65a847fc6767e8d0e5393488164480eea660a68d85b4d55ca29' },
    'linux-arm64': { bytes: 87650715, sha256: '185a37b93c078fa4c9ebc70965b2e183bed7f28e94f93f3adcb36c12d2162847' },
  },
}
