import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(__dirname, '..')

describe('generated reference', () => {
  it('is up to date with the source', () => {
    expect(() => execFileSync('node', [join(ROOT, 'scripts/gen-reference.mjs'), '--check'], { stdio: 'pipe' })).not.toThrow()
  })

  it('documents the player host events and the uploader progress event', () => {
    const ref = JSON.parse(readFileSync(join(ROOT, 'reference.json'), 'utf8'))
    const player = ref.components.find((c: any) => c.tag === 'audiodn-player')
    const uploader = ref.components.find((c: any) => c.tag === 'audiodn-uploader')
    for (const e of ['adn-play', 'adn-pause', 'adn-ended', 'adn-timeupdate', 'adn-track-change', 'adn-output-selected']) {
      expect(player.events).toContain(e)
    }
    expect(uploader.events).toContain('upload-progress')
    expect(player.attributes.find((a: any) => a.name === 'outputs').deprecated).toBe(false)
    expect(player.attributes.find((a: any) => a.name === 'variants').deprecated).toBe(true)
  })

  it('every documented attribute has a description', () => {
    const ref = JSON.parse(readFileSync(join(ROOT, 'reference.json'), 'utf8'))
    const missing = ref.components.flatMap((c: any) => c.attributes.filter((a: any) => !a.description).map((a: any) => `${c.tag} ${a.name}`))
    expect(missing).toEqual([])
  })
})
