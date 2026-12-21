const fs = require('fs')
const path = require('path')
const zlib = require('zlib')

const root = path.join(__dirname, '..')
const buildDir = path.join(root, 'build')
const iconsDir = path.join(buildDir, 'icons')
const assetsDir = path.join(root, 'assets')
fs.mkdirSync(iconsDir, { recursive: true })
fs.mkdirSync(assetsDir, { recursive: true })

const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
const crc32 = (buf) => {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0)
  const t = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
  return Buffer.concat([len, t, data, crc])
}
function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0
  const raw = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    const o = y * (width * 4 + 1)
    raw[o] = 0
    rgba.copy(raw, o + 1, y * width * 4, (y + 1) * width * 4)
  }
  const idat = zlib.deflateSync(raw, { level: 9 })
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])
}
function distSeg(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay
  const c1 = wx * vx + wy * vy
  if (c1 <= 0) return Math.hypot(px - ax, py - ay)
  const c2 = vx * vx + vy * vy
  if (c2 <= c1) return Math.hypot(px - bx, py - by)
  const b = c1 / c2
  return Math.hypot(px - (ax + b * vx), py - (ay + b * vy))
}
function inRoundedRect(x, y) {
  const r = 104, x0 = 36, x1 = 476, y0 = 36, y1 = 476
  if (x < x0 || x > x1 || y < y0 || y > y1) return false
  const cx = Math.min(Math.max(x, x0 + r), x1 - r)
  const cy = Math.min(Math.max(y, y0 + r), y1 - r)
  return Math.hypot(x - cx, y - cy) <= r
}
function sample(x, y) {
  if (!inRoundedRect(x, y)) return [0, 0, 0, 0]
  const w = 18
  const white =
    distSeg(x, y, 176, 176, 276, 256) <= w ||
    distSeg(x, y, 276, 256, 176, 336) <= w ||
    distSeg(x, y, 296, 336, 392, 336) <= w
  return white ? [255, 255, 255, 255] : [0, 0, 0, 255]
}
function render(size) {
  const ss = 4
  const out = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const fx = ((px + (sx + 0.5) / ss) / size) * 512
          const fy = ((py + (sy + 0.5) / ss) / size) * 512
          const c = sample(fx, fy)
          r += c[0]; g += c[1]; b += c[2]; a += c[3]
        }
      }
      const n = ss * ss
      const i = (py * size + px) * 4
      out[i] = Math.round(r / n); out[i + 1] = Math.round(g / n)
      out[i + 2] = Math.round(b / n); out[i + 3] = Math.round(a / n)
    }
  }
  return encodePNG(size, size, out)
}
const sizes = [16, 32, 48, 64, 128, 256, 512]
const pngs = {}
for (const s of sizes) {
  pngs[s] = render(s)
  fs.writeFileSync(path.join(iconsDir, `${s}x${s}.png`), pngs[s])
}
fs.writeFileSync(path.join(buildDir, 'icon.png'), pngs[512])

const icoSizes = [16, 32, 48, 64, 128, 256]
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(icoSizes.length, 4)
const entries = []
const blobs = []
let offset = 6 + icoSizes.length * 16
for (const s of icoSizes) {
  const png = pngs[s]
  const e = Buffer.alloc(16)
  e[0] = s === 256 ? 0 : s; e[1] = s === 256 ? 0 : s
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6)
  e.writeUInt32LE(png.length, 8); e.writeUInt32LE(offset, 12)
  entries.push(e); blobs.push(png); offset += png.length
}
fs.writeFileSync(path.join(buildDir, 'icon.ico'), Buffer.concat([header, ...entries, ...blobs]))

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 600">
  <rect x="36" y="36" width="440" height="440" rx="104" fill="#000"/>
  <path d="M176 176 L276 256 L176 336" fill="none" stroke="#fff" stroke-width="36" stroke-linecap="round" stroke-linejoin="round"/>
  <line x1="296" y1="336" x2="392" y2="336" stroke="#fff" stroke-width="36" stroke-linecap="round"/>
  <text x="256" y="565" text-anchor="middle" font-family="Arial, sans-serif" font-weight="800" font-size="96" fill="#000">DEV</text>
</svg>`
fs.writeFileSync(path.join(assetsDir, 'logo.svg'), svg)
console.log('Icons generated in build/, build/icons/, assets/logo.svg')