import { describe, expect, it } from 'vitest'
import { worldManifest, worldManifests } from './manifest'

describe('world content manifests', () => {
  it('has one stable manifest for every playable world', () => {
    expect(worldManifests).toHaveLength(4)
    expect(new Set(worldManifests.map(item => item.id)).size).toBe(4)
    for (const item of worldManifests) {
      expect(item.domainId).toMatch(/^world\./)
      expect(item.generator.version).toMatch(/^\d+\.\d+\.\d+$/)
      expect(item.contentManifest).toMatch(/^sha256:/)
      expect(item.checkpoint).toContain('checkpoint-1')
      expect(item.visualProjection).toBe(true)
      expect(item.playableSystems.length).toBeGreaterThanOrEqual(3)
    }
  })

  it('keeps the orbital city seed and rules profile reproducible', () => {
    const city = worldManifest('orbital-city')
    expect(city.generator.seed).toBe(2048)
    expect(city.rulesProfile).toBe('orionis-orbital-city/v1')
    expect(city.domainId).toBe('world.orionis.orbital-city')
  })
})
