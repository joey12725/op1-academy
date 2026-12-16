import { asPlace, type Place } from './places'
import { create } from 'zustand'
import { read, write } from '../lib/storage'
export type Visuals = {
  place: Place
  style: 'female' | 'male'
  skin: string
  opacity: number
  handScale: number
  numbers: boolean
  tips: boolean
  notes: boolean
  accidentals: 'sharp' | 'flat'
  octaves: boolean
  clearLabels: boolean
  shadow: boolean
}
export const skinTones = ['#f5d3b7', '#e4ab80', '#ca8968', '#a6603d', '#824933', '#603626']
export const initialVisuals: Visuals = {
  place: 'void',
  style: 'female',
  skin: skinTones[1],
  opacity: 85,
  handScale: 100,
  numbers: true,
  tips: false,
  notes: false,
  accidentals: 'sharp',
  octaves: false,
  clearLabels: true,
  shadow: true,
}
// The original 90% default represented an undersized view. Keep deliberate
// size changes and all other appearance preferences when upgrading.
const saved = read<Partial<Visuals> & { calibrated?: boolean }>('view', {})
export const useVisual = create<Visuals>(() => ({
  ...initialVisuals,
  ...saved,
  place: asPlace(saved?.place),
  handScale:
    saved?.handScale && (saved.calibrated || saved.handScale !== 90)
      ? saved.handScale
      : initialVisuals.handScale,
}))
export const visual = useVisual.setState
useVisual.subscribe((v) => write('view', { ...v, calibrated: true }))
