// Join the finished frames and the song. A little grain hides banding in the
// dark gradients. Writes trailer/.work/op1-academy-trailer.mp4.
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { resolve } from 'node:path'
const work = process.env.TRAILER_WORK ?? resolve(import.meta.dirname, '.work')
const count = readdirSync(resolve(work, 'frames')).filter((f) => f.endsWith('.jpg')).length
const last = Number(
  readdirSync(resolve(work, 'frames'))
    .filter((f) => f.endsWith('.jpg'))
    .sort()
    .at(-1)
    .slice(0, 5),
)
if (count !== last + 1)
  throw new Error('Missing frames: found ' + count + ' of ' + (last + 1) + '. Run render.mjs again.')
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    '24',
    '-i',
    resolve(work, 'frames/%05d.jpg'),
    '-i',
    resolve(work, 'song.wav'),
    '-vf',
    'noise=alls=4:allf=t,format=yuv420p',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '19',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-c:a',
    'aac',
    '-b:a',
    '256k',
    '-t',
    String(count / 24),
    '-movflags',
    '+faststart',
    resolve(work, 'op1-academy-trailer.mp4'),
  ],
  { stdio: 'inherit' },
)
console.log('joined ' + count + ' frames, ' + (count / 24).toFixed(1) + ' s')
