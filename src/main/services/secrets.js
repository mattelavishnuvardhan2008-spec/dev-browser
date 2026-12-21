const { app, safeStorage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

function storePath() { return path.join(app.getPath('userData'), 'secure-store.json') }
function readStore() {
  try {
    const p = storePath()
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {}
  } catch { return {} }
}
function writeStore(obj) {
  const p = storePath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8')
}
async function canEncrypt() {
  try {
    if (typeof safeStorage.isAsyncEncryptionAvailable === 'function') return await safeStorage.isAsyncEncryptionAvailable()
    return safeStorage.isEncryptionAvailable()
  } catch { return false }
}
async function encryptText(raw) {
  if (typeof safeStorage.encryptStringAsync === 'function') return Buffer.from(await safeStorage.encryptStringAsync(raw))
  return safeStorage.encryptString(raw)
}
async function decryptBuf(buf) {
  if (typeof safeStorage.decryptStringAsync === 'function') return await safeStorage.decryptStringAsync(buf)
  return safeStorage.decryptString(buf)
}
async function setSecret(key, value) {
  const store = readStore()
  if (!value || !String(value).trim()) {
    delete store[key]
  } else {
    const raw = String(value).trim()
    if (await canEncrypt()) store[key] = { enc: true, v: (await encryptText(raw)).toString('base64') }
    else store[key] = { enc: false, v: Buffer.from(raw, 'utf8').toString('base64') }
  }
  writeStore(store)
}
async function getSecret(key) {
  const item = readStore()[key]
  if (!item || !item.v) return ''
  try {
    const buf = Buffer.from(item.v, 'base64')
    if (item.enc && await canEncrypt()) return await decryptBuf(buf)
    return buf.toString('utf8')
  } catch { return '' }
}
async function hasSecret(key) { return Boolean(await getSecret(key)) }
async function deleteSecret(key) { const store = readStore(); delete store[key]; writeStore(store) }

module.exports = { setSecret, getSecret, hasSecret, deleteSecret }