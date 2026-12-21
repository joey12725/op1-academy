import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync, lstatSync } from 'node:fs'
import { homedir } from 'node:os'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'

export const home = resolve(process.env.OP1_ACADEMY_HOME || join(homedir(), '.config', 'op1-academy'))
export const guideFolder = resolve(
  process.env.OP1_ACADEMY_GUIDE || join(homedir(), '.cache', 'op1-academy', 'guide'),
)
export const resource = 'https://api.openai.com/v1'
export const astra = 'gpt-6.3-astra'
export const luna = 'gpt-6-luna-fast-low'
export const voiceId = 'nPczCjzI2devNBz1zQrb'
export class PublicError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
export function readLocal(file, fallback) {
  try {
    const path = join(home, file)
    if (!lstatSync(path).isFile()) throw Error('Expected a regular file.')
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') return fallback
    throw new PublicError(500, 'Could not read local settings. Check the Academy config folder.')
  }
}
export function saveLocal(file, data) {
  mkdirSync(home, { recursive: true, mode: 0o700 })
  const tmp = join(home, randomUUID() + '.tmp')
  try {
    writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
    renameSync(tmp, join(home, file))
  } finally {
    rmSync(tmp, { force: true })
  }
}
export function endpoint(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new PublicError(400, 'Enter the complete API base URL including https:// and the version path.')
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)))
  )
    throw new PublicError(
      400,
      'Use HTTPS or a local loopback API address. Put credentials in the key field.',
    )
  return url.href.replace(/\/+$/, '')
}
const model = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[\w./:+-]+$/)
const key = z
  .string()
  .trim()
  .max(4096)
  .regex(/^[\x21-\x7e]*$/)
export const configInput = z
  .object({
    baseUrl: z.string().min(1).max(512).optional(),
    model: model.optional(),
    apiKey: key.optional(),
    elevenKey: key.optional(),
    clearApi: z.boolean().optional(),
    clearEleven: z.boolean().optional(),
    transcriptionModel: model.optional(),
    cleanupModel: model.optional(),
    voiceId: z
      .string()
      .regex(/^[A-Za-z0-9_-]{10,80}$/)
      .optional(),
    mode: z.enum(['chatgpt', 'api']).optional(),
    audioCapable: z.boolean().optional(),
    cleanupEnabled: z.boolean().optional(),
    sendSpeech: z.boolean().optional(),
  })
  .strict()
export function defaults() {
  return {
    baseUrl: resource,
    model: astra,
    mode: 'api',
    transcriptionModel: 'gpt-4o-transcribe',
    cleanupModel: luna,
    voiceId,
    audioCapable: true,
    cleanupEnabled: true,
    sendSpeech: true,
  }
}
export function getConfig() {
  return { ...defaults(), ...readLocal('providers.json', {}) }
}
export function changedConfig(current, input) {
  const { clearApi, clearEleven, ...valid } = configInput.parse(input)
  if (valid.baseUrl !== undefined) {
    valid.baseUrl = endpoint(valid.baseUrl)
    if (valid.baseUrl !== endpoint(current.baseUrl) && !valid.apiKey && current.apiKey && !clearApi)
      throw new PublicError(
        400,
        'Enter a new key for the new endpoint. Saved credentials stay with their original host.',
      )
  }
  if (!valid.apiKey) delete valid.apiKey
  if (!valid.elevenKey) delete valid.elevenKey
  const next = { ...current, ...valid }
  if (clearApi) delete next.apiKey
  if (clearEleven) delete next.elevenKey
  return next
}
export function saveConfig(input) {
  const result = changedConfig(getConfig(), input)
  saveLocal('providers.json', result)
  return result
}
