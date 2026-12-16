// The table surface is in the same coordinates as the playable instrument.
export const tableY = -0.568
function room(
  label: string,
  key: number,
  fill: number,
  sky: number,
  ground: number,
  light: number,
  sun: [number, number, number],
) {
  return { label, key, fill, sky, ground, light, sun }
}
export const places = {
  void: room('Void', 0xfff9f5, 0xdce8ff, 0xffffff, 0xc5ced5, 2.25, [-7, 12, -6]),
  flight: room('Sunset flight', 0xffbb8e, 0xb79cfb, 0xffe4e8, 0x8079ba, 2.58, [-12, 7, -3]),
  cafe: room('Coffee shop', 0xffe1af, 0xffebd8, 0xfbf6ed, 0xbd7948, 2.48, [-9, 12, -5]),
  desk: room('Lo-fi desk', 0xffc38b, 0x888bff, 0xdee0ff, 0x9866a5, 2.52, [9, 9, -7]),
  records: room('Vinyl lounge', 0xffbf7e, 0xff9483, 0xffe6dc, 0x8f3f37, 2.51, [-7, 12, -6]),
  cabin: room('Snow cabin', 0xffc281, 0x81a6ff, 0xe2edff, 0xd0845a, 2.55, [-9, 10, 2]),
  garden: room('Koi garden', 0xffefd3, 0xffcce6, 0xe6f6dc, 0xb47f74, 2.32, [8, 12, -3]),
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
export function placeCamera(canvas: HTMLCanvasElement) {
  const place = asPlace(canvas.closest<HTMLElement>('[data-place]')?.dataset.place)
  return place === 'void' ? { place, room: 1, offset: 0 } : { place, room: 0.556, offset: 0.122 }
}
