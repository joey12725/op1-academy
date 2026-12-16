import { create } from 'zustand'
import { read, write } from '../lib/storage'
export type Visuals = {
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
  style: 'female',
  skin: skinTones[1],
  opacity: 85,
  handScale: 90,
  numbers: true,
  tips: false,
  notes: false,
  accidentals: 'sharp',
  octaves: false,
  clearLabels: true,
  shadow: true,
}
export const useVisual = create<Visuals>(() => ({
  ...initialVisuals,
  ...read<Partial<Visuals>>('view', {}),
}))
export const visual = useVisual.setState
useVisual.subscribe((v) => write('view', v))
