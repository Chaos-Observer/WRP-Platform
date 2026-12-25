export type WorldManifest = {
  id: 'pelagos' | 'alpine' | 'helios' | 'orbital-city'
  domainId: string
  title: string
  generator: { algorithm: string; version: string; seed: number }
  rulesProfile: string
  contentManifest: string
  checkpoint: string
  authority: 'domain-instance'
  visualProjection: boolean
  playableSystems: readonly string[]
}

/**
 * Stable content declarations shared by the catalogue, world clients and release checks.
 * These values identify a reproducible visual/content seed. They never claim that a
 * remote DomainInstance is online or that the portal owns the authoritative state.
 */
export const worldManifests: readonly WorldManifest[] = [
  {
    id: 'pelagos',
    domainId: 'world.pelagos',
    title: '沧海环礁',
    generator: { algorithm: 'wrp-terrain-noise', version: '1.0.0', seed: 7319 },
    rulesProfile: 'pelagos-survey/v1',
    contentManifest: 'sha256:pelagos-preview-content-v1',
    checkpoint: 'pelagos-preview/checkpoint-1',
    authority: 'domain-instance',
    visualProjection: true,
    playableSystems: ['terrain', 'survey', 'habitat-repair', 'checkpoint-export'],
  },
  {
    id: 'alpine',
    domainId: 'world.alpine',
    title: '北岭气象站',
    generator: { algorithm: 'wrp-mountain-sdf', version: '1.0.0', seed: 4127 },
    rulesProfile: 'alpine-observation/v1',
    contentManifest: 'sha256:alpine-preview-content-v1',
    checkpoint: 'alpine-preview/checkpoint-1',
    authority: 'domain-instance',
    visualProjection: true,
    playableSystems: ['terrain', 'instrument-calibration', 'cooperative-observation', 'station-return'],
  },
  {
    id: 'helios',
    domainId: 'world.helios',
    title: '赫利俄斯前哨',
    generator: { algorithm: 'wrp-coastal-biome', version: '1.0.0', seed: 9831 },
    rulesProfile: 'helios-frontier/v1',
    contentManifest: 'sha256:helios-preview-content-v1',
    checkpoint: 'helios-preview/checkpoint-1',
    authority: 'domain-instance',
    visualProjection: true,
    playableSystems: ['terrain', 'sample-collection', 'beacon-construction', 'handoff'],
  },
  {
    id: 'orbital-city',
    domainId: 'world.orionis.orbital-city',
    title: '曙光轨道城',
    generator: { algorithm: 'wrp-orbital-city-lcg', version: '1.0.0', seed: 2048 },
    rulesProfile: 'orionis-orbital-city/v1',
    contentManifest: 'sha256:orionis-orbital-city-preview-content-v1',
    checkpoint: 'orionis-preview/checkpoint-1',
    authority: 'domain-instance',
    visualProjection: true,
    playableSystems: ['orbital-navigation', 'district-selection', 'cargo-logistics', 'agent-simulation'],
  },
] as const

export function worldManifest(id: WorldManifest['id']): WorldManifest {
  const manifest = worldManifests.find(item => item.id === id)
  if (!manifest) throw new Error(`Unknown world manifest: ${id}`)
  return manifest
}
