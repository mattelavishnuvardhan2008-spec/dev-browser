const { app, safeStorage } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

function storePath() {
  return path.join(app.getPath('userData'), 'secure-store.json')
}

function readStore() {
  try {
    const p = storePath()
    if (!fs.existsSync(p)) return {}
    return JSON.parse(fs.readFileSync(p, 'utf8'))
  } catch {
    return {}
  }
}

function writeStore(obj) {
  const p = storePath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  fs.writeFileSync(p, JSON.stringify(obj, null, 2), 'utf8')
}

function setSecret(key, value) {
  const store = readStore()
  if (!value || !String(value).trim()) {
    delete store[key]
  } else {
    const raw = String(value).trim()
    if (safeStorage.isEncryptionAvailable()) {
      store[key] = { enc: true, v: safeStorage.encryptString(raw).toString('base64') }
    } else {
      store[key] = { enc: false, v: Buffer.from(raw, 'utf8').toString('base64') }
    }
  }
  writeStore(store)
}

function getSecret(key) {
  const store = readStore()
  const item = store[key]
  if (!item || !item.v) return ''
  try {
    const buf = Buffer.from(item.v, 'base64')
    if (item.enc && safeStorage.isEncryptionAvailable()) {
      return safeStorage.decryptString(buf)
    }
    return buf.toString('utf8')
  } catch {
    return ''
  }
}

function hasSecret(key) {
  return Boolean(getSecret(key))
}

function deleteSecret(key) {
  const store = readStore()
  delete store[key]
  writeStore(store)
}

module.exports = { setSecret, getSecret, hasSecret, deleteSecret }