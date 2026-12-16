// Browser binding for the optional local op1emu build. Portions adapted from its web/worker.js
// and web/opfs-fs.js, Copyright (c) 2026 op1emu. MIT, see OP1EMU-LICENSE.txt.
// All guest storage is temporary. No OPFS, remote endpoints, external USB or device file writes.
const base = '/runtime/op1/'
const snapshot = 2
let cpu,
  started = false,
  running = false,
  busy = false,
  next
const post = (type, detail = {}) => self.postMessage({ type, ...detail })
function fail(message) {
  running = false
  post('error', { message })
  self.close()
}
async function load() {
  const [module, { default: create }, response] = await Promise.all([
    WebAssembly.compileStreaming(fetch(base + 'op1emu-web.wasm')),
    import('/runtime/op1/op1emu-web.mjs'),
    fetch(base + 'bootrom.bin'),
  ])
  if (!response.ok) throw Error()
  const boot = new Uint8Array(await response.arrayBuffer())
  if (boot.length !== 32768) throw Error()
  // Never forward guest strings or device information to a log or the page.
  const engine = await new Promise((resolve, reject) => {
    create({
      print() {},
      printErr() {},
      onAbort: () => reject(Error()),
      locateFile: (file) => new URL(base + file, self.location.origin).href,
      instantiateWasm(imports, done) {
        WebAssembly.instantiate(module, imports)
          .then((instance) => done(instance, module))
          .catch(reject)
        return {}
      },
    }).then(resolve, reject)
  })
  return { engine, boot }
}

// Files are immutable Blob views. Limit the flash read cache to 16 MiB.
// The chip emulator applies writes to its own in-memory snapshot.
function mount(FS, files) {
  const reader = new FileReaderSync(),
    chunk = 256 * 1024
  const readonly = () => {
    throw new FS.ErrnoError(63)
  }
  const cache = new Map()
  function read(file, target, offset, length, start) {
    let done = 0
    const total = Math.min(length, file.size - start)
    while (done < total) {
      const pos = start + done
      const page = Math.floor(pos / chunk)
      const key = file.id + ':' + page
      let bytes = cache.get(key)
      if (!bytes) {
        bytes = new Uint8Array(reader.readAsArrayBuffer(file.blob.slice(page * chunk, (page + 1) * chunk)))
        if (cache.size >= 64) cache.delete(cache.keys().next().value)
        cache.set(key, bytes)
      }
      const index = pos % chunk
      const count = Math.min(total - done, bytes.length - index)
      if (count <= 0) throw new FS.ErrnoError(29)
      target.set(bytes.subarray(index, index + count), offset + done)
      done += count
    }
    return done
  }
  const nodeOps = {
    getattr: (n) => ({
      dev: 1,
      ino: n.id,
      mode: n.mode,
      nlink: 1,
      uid: 0,
      gid: 0,
      rdev: 0,
      size: n.size,
      atime: new Date(0),
      mtime: new Date(0),
      ctime: new Date(0),
      blksize: 4096,
      blocks: Math.ceil(n.size / 4096),
    }),
    lookup() {
      throw new FS.ErrnoError(44)
    },
    readdir: (n) => ['.', '..', ...Object.keys(n.contents)],
    mknod: readonly,
    rename: readonly,
    symlink: readonly,
    setattr: readonly,
    unlink: readonly,
    rmdir: readonly,
  }
  const streamOps = {
    read: ({ node }, buf, offset, length, position) => read(node, buf, offset, length, position),
    write: readonly,
    llseek(stream, offset, whence) {
      const pos = offset + (whence === 1 ? stream.position : whence === 2 ? stream.node.size : 0)
      if (pos < 0) throw new FS.ErrnoError(28)
      return pos
    },
  }
  function make(parent, name, blob) {
    const n = FS.createNode(parent, name, blob ? 0o100444 : 0o40555)
    Object.assign(n, {
      node_ops: nodeOps,
      stream_ops: streamOps,
      blob,
      size: blob?.size ?? 4096,
      contents: blob ? null : {},
    })
    if (parent) parent.contents[name] = n
    return n
  }
  FS.mkdir('/data')
  FS.mount(
    {
      mount() {
        const root = make(null, '/')
        for (const [name, blob] of Object.entries(files)) make(root, name, blob)
        return root
      },
    },
    {},
    '/data',
  )
  FS.chdir('/data')
}

function test() {
  // Execute a few synthetic Blackfin instructions, including the deferred compiler path.
  const code = [0xcc0d, 0x4210, 0, 0, 0x0010]
  const bytes = new Uint8Array(16 + 2 * code.length),
    v = new DataView(bytes.buffer)
  v.setUint32(0, 0xc000, true)
  v.setUint32(4, 0xffa00000, true)
  v.setUint32(8, 2 * code.length, true)
  code.forEach((word, i) => v.setUint16(16 + 2 * i, word, true))
  // Exercise cross-page reads, EOF, and the same file mount that a real session will use.
  const marker = new Blob([new Uint8Array(262143), new Uint8Array([8, 19, 21])])
  mount(cpu.FS, { 'test.ldr': new Blob([bytes]), probe: marker })
  const read = cpu.FS.readFile('/data/probe')
  if (read.length !== marker.size || read[262143] !== 8 || read[262145] !== 21) throw Error()
  if (
    cpu._op1_start(
      cpu.stringToNewUTF8('/missing.nand'),
      cpu.stringToNewUTF8('/data/test.ldr'),
      snapshot | 1,
      0,
      0,
    )
  )
    throw Error()
  for (let i = 0; i < 50 && cpu._op1_step(100) >= 0; i++) {}
  if (!cpu._op1_finished()) throw Error()
  post('verified')
  self.close()
}

function send(frame) {
  busy = true
  self.postMessage(frame, [frame.pixels.buffer])
}
function onFrame(ptr, w, h) {
  if (w !== 200 || h !== 400) return
  const pixels = new Uint8ClampedArray(w * h * 4)
  const source = cpu.HEAPU16.subarray(ptr / 2, ptr / 2 + w * h)
  for (let x = 0; x < h; x++)
    for (let y = 0; y < w; y++) {
      const color = source[(h - 1 - x) * w + y]
      const r = color >> 11,
        g = (color >> 5) & 63,
        b = color & 31
      const i = (x + y * h) * 4
      pixels[i] = (r << 3) | (r >> 2)
      pixels[i + 1] = (g << 2) | (g >> 4)
      pixels[i + 2] = (b << 3) | (b >> 2)
      pixels[i + 3] = 255
    }
  const frame = { type: 'frame', pixels }
  if (busy) next = frame
  else send(frame)
}

const channel = new MessageChannel()
channel.port1.onmessage = advance
function advance() {
  if (!running) return
  try {
    const wait = cpu._op1_step(8)
    if (wait < 0) return fail('The guest stopped. You can restart it with your original files unchanged.')
    if (wait > 0.5) setTimeout(advance, wait)
    else channel.port2.postMessage(0)
  } catch {
    fail('The emulator stopped while running. Your device files are unchanged.')
  }
}
async function start({ type, nand, otp, port, volume, com }) {
  const check = type === 'test'
  if (
    !check &&
    (!(nand instanceof Blob) || nand.size !== 553648128 || !(otp instanceof Blob) || otp.size !== 8192)
  )
    return fail('Check both file sizes before starting.')
  let error =
    'The engine could not load. Check this browser supports the required WebAssembly features, or repair the install.'
  try {
    const { engine, boot } = await load()
    cpu = engine
    if (check) {
      error = 'The test program did not finish. Try current desktop Chromium or repair the install.'
      return test()
    }
    error = 'Could not start this snapshot. Check the device files are compatible and still readable.'
    mount(cpu.FS, { 'nand.bin': nand, 'otp.bin': otp, 'bootrom.bin': new Blob([boot]) })
    cpu.onFrame = onFrame
    if (port) {
      port.onmessage = ({ data }) => {
        if (running) cpu._op1_audio_report(data.consumed, data.playing ? 1 : 0)
      }
      cpu.onAudio = (ptr, count) => {
        const samples = cpu.HEAPF32.slice(ptr / 4, ptr / 4 + count * 2)
        port.postMessage(samples, [samples.buffer])
      }
    }
    if (
      cpu._op1_start(
        cpu.stringToNewUTF8('/data/nand.bin'),
        cpu.stringToNewUTF8(''),
        snapshot,
        0,
        port ? 100 : 0,
      )
    )
      throw Error()
    cpu._op1_volume(volume)
    if (com) cpu._op1_key(5, 12, 1, 0)
    running = true
    post('booting')
    advance()
  } catch {
    fail(error)
  }
}
self.onmessage = ({ data }) => {
  if (!started && (data.type === 'test' || data.type === 'boot')) {
    started = true
    void start(data)
    return
  }
  if (!running) return
  if (data.type === 'drawn') {
    busy = false
    if (next) {
      send(next)
      next = null
    }
  }
  if (data.type === 'volume') cpu._op1_volume(data.value)
  if (data.type === 'key') cpu._op1_key(data.bank, data.pin, data.down ? 1 : 0, data.delay || 0)
  if (data.type === 'tilt') cpu._op1_accel(data.x, data.y, data.z)
}
