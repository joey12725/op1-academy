import { it, describe, expect } from 'vitest'
import { blankScreen } from '../src/instrument/exampleScreen'
import { screenMovie, validVisual } from '../src/instrument/movie'
import { movieActor } from '../src/instrument/movieActor'
import { stopPoints, breaks } from '../src/instrument/signalFlow'
import { screenSettings } from '../src/instrument/screenSettings'
import { screenPath } from '../src/instrument/screenPath'

describe('Shift + Mixer', () => {
  it('zero drive, clean EQ and a single muted track leave an audible route', () => {
    const m = blankScreen('synth')
    m.page = 'signal'
    m.tape.mute = [true, false, true, true]
    m.settings.mix.master = [0, 45, 0, 30]
    m.settings.mix.eq = [0, 0, 0, 0]
    expect(stopPoints(m)).toEqual([])
    m.tape.volumes[1] = 0
    m.tape.level = 0
    m.settings.mix.volume = 0
    m.settings.mix.master[1] = 0
    expect(stopPoints(m)).toEqual(['volume', 'master', 'tracks', 'record'])
    expect(screenSettings(m)?.spec).toEqual({ screen: 'Signal flow', silent: 'volume' })
    expect(validVisual({ screen: 'Signal flow', silent: 'reset' })).toBeUndefined()
    expect(validVisual({ screen: 'Drive', silent: 'volume' })).toEqual({ screen: 'Drive' })
  })
  it('routes each warning through the right controls, with Record off, in both playback directions', () => {
    for (const point of breaks) {
      const spec = { screen: 'Signal flow', silent: point }
      const scene = screenMovie(spec)
      const poses = new Set<string>()
      const at = (x: number) => scene.sample(x * scene.duration).state
      expect(stopPoints(at(0))).toEqual([point])
      expect(at(0.02).page).toBe('signal')
      for (let i = 0; i <= 80; i++) {
        const pose = movieActor(scene, (i * scene.duration) / 80, true, false)
        for (const id of pose.lit) poses.add(id)
        expect(pose.pressed.has('rec')).toBe(false)
        expect(pose.preview!.tape.recording).toBe(false)
      }
      expect(poses).toContain(point === 'volume' ? 'volume' : point === 'record' ? 'k3' : 'k0')
      if (point === 'master') expect(poses).toContain('t4')
      if (point === 'tracks') expect(poses).toContain('t1')
      expect(at(1).page).toBe('signal')
      expect(stopPoints(at(0.95))).toEqual([])
      expect(stopPoints(at(0.1))).toEqual([point])
      expect(screenPath(spec).path![0].grip.keys).toEqual(['shift', 'mixer'])
    }
  })
})
