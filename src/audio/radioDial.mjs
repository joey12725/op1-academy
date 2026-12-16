import { z } from 'zod'

// Only public directory metadata is kept in the browser. A saved setting, a
// teacher action or a backup cannot supply a URL for the local service to open.
export const countryCode = z.string().regex(/^[A-Z]{2}$/)
export const placeSchema = z
  .object({
    name: z.string().min(1).max(80),
    region: z.string().max(80),
    country: z.string().min(1).max(80),
    code: countryCode,
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    countryWide: z.boolean(),
  })
  .strict()
export const stationSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(96),
  region: z.string().max(80),
  tags: z.string().max(80),
  codec: z.enum(['MP3', 'AAC', 'OGG']),
  area: z.enum(['local', 'nearby', 'region', 'country']),
})
export const bandSize = 16
export const dialSchema = z.object({
  place: placeSchema,
  stations: z
    .array(stationSchema)
    .min(1)
    .max(6 * bandSize),
})
