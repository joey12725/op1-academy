// Key light, fill and hemisphere in sRGB. The last value marks the
// join of the far scene and the horizontal surface in the artwork.
function place(
  label: string,
  key: number,
  fill: number,
  sky: number,
  ground: number,
  light: number,
  edge: number,
) {
  return { label, key, fill, sky, ground, light, edge }
}
export const places = {
  void: place('Void', 0xfff9f5, 0xdce8ff, 0xffffff, 0xc5ced5, 2.25, 0),
  desk: place('Lo-fi desk', 0xffcf96, 0x8499ff, 0xe5ecff, 0xca8c73, 2.52, 0.279),
  picnic: place('Lakeside picnic', 0xfff2cd, 0xbdebe9, 0xeffbff, 0xc7ab86, 2.44, 0.301),
  flight: place('Sunset flight', 0xffc4a1, 0xc3a0ff, 0xffe9f9, 0x8d80bd, 2.44, 0.628),
  pool: place('Poolside', 0xfff6e4, 0x92ecff, 0xe9ffff, 0x81d9dd, 2.42, 0.293),
  cafe: place('Coffee shop', 0xffdfa8, 0xffecdd, 0xfff8f1, 0xd1986e, 2.38, 0.235),
  train: place('Night train', 0xfbd4a6, 0x639aff, 0xcbdfff, 0x7596c8, 2.24, 0.528),
  cabin: place('Snow cabin', 0xffd090, 0x81a6ff, 0xe8ebff, 0xd0845a, 2.48, 0.555),
  roof: place('Neon rooftop', 0xffb6d9, 0x42d6fe, 0xdeceff, 0x92299b, 2.19, 0.524),
  sea: place('Ocean pier', 0xffd49a, 0x94ddff, 0xffebe0, 0xa2cdc4, 2.49, 0.535),
  orbit: place('In orbit', 0xa5dbff, 0xfcd7ac, 0xc8daff, 0x657eb6, 2.66, 0.497),
  garden: place('Koi garden', 0xffefd3, 0xffcce6, 0xe6f6dc, 0xb47f74, 2.32, 0.55),
  records: place('Vinyl lounge', 0xffbf7e, 0xff9483, 0xffe6dc, 0x8f3f37, 2.51, 0.588),
  greenhouse: place('Greenhouse', 0xfff3cf, 0x91d0ba, 0xe6fff5, 0x8bad78, 2.3, 0.58),
  canyon: place('Desert camper', 0xffdda8, 0x99def9, 0xfff2dd, 0xe89265, 2.47, 0.555),
  reef: place('Aquarium', 0x93f8ff, 0xf685d6, 0xdcd9ff, 0x7394e4, 2.21, 0.54),
}
export type Place = keyof typeof places
export type Setting = Exclude<Place, 'void'>
export function asPlace(raw: unknown): Place {
  return typeof raw === 'string' && Object.hasOwn(places, raw) ? (raw as Place) : 'void'
}
export function backdrop(place: Place, thumbnail = false) {
  return place === 'void'
    ? undefined
    : { backgroundImage: 'url("/places/' + (thumbnail ? 'thumbs/' : '') + place + '.webp")' }
}

// Both cameras include room for a toolbar above the instrument. Keep a
// generous playing surface without shrinking keys on a narrow screen.
export function placeCamera(canvas: HTMLCanvasElement) {
  const outer = canvas.closest<HTMLElement>('[data-place]')
  const place = asPlace(outer?.dataset.place)
  return place === 'void' ? { place, room: 1, offset: 0 } : { place, room: 0.568, offset: 0.12 }
}
