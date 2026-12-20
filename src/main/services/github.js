const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const secrets = require('./secrets')

let pollAbort = false

function configPath() {
  return path.join(app.getPath('userData'), 'github-config.json')
}

function loadConfig() {
  try {
    const p = configPath()
    if (!fs.existsSync(p)) return { clientId: '' }
    return { clientId: '', ...JSON.parse(fs.readFileSync(p, 'utf8')) }
  } catch {
    return { clientId: '' }
  }
}

function saveConfig({ clientId }) {
  const next = { clientId: String(clientId || '').trim() }
  fs.mkdirSync(path.dirname(configPath()), { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf8')
  return getPublicConfig()
}

function getPublicConfig() {
  const cfg = loadConfig()
  return {
    clientId: cfg.clientId || '',
    hasToken: secrets.hasSecret('github_token'),
  }
}

function apiHeaders(token) {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Dev-Browser',
    'Content-Type': 'application/json',
  }
}

async function getUserWithToken(token) {
  const res = await fetch('https://api.github.com/user', { headers: apiHeaders(token) })
  if (!res.ok) throw new Error(`GitHub user failed (${res.status})`)
  const data = await res.json()
  return { login: data.login, name: data.name || data.login, avatar: data.avatar_url || '' }
}

async function getUser() {
  const token = secrets.getSecret('github_token')
  if (!token) return null
  try {
    return await getUserWithToken(token)
  } catch {
    return null
  }
}

function logout() {
  pollAbort = true
  secrets.deleteSecret('github_token')
  return { ok: true }
}

function cancelDeviceFlow() {
  pollAbort = true
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function startDeviceFlow({ clientId, onDeviceCode, onSuccess, onError }) {
  const cid = String(clientId || loadConfig().clientId || '').trim()
  if (!cid) {
    onError('Enter your GitHub OAuth App Client ID first (Settings → Developer settings → OAuth Apps → Enable Device Flow).')
    return
  }

  pollAbort = false

  try {
    const res = await fetch('https://github.com/login/device/code', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: cid, scope: 'repo read:user' }),
    })
    const data = await res.json()
    if (!res.ok || data.error) {
      throw new Error(data.error_description || data.error || `Device code failed (${res.status})`)
    }

    let interval = Math.max(Number(data.interval || 5), 5)

    onDeviceCode({
      user_code: data.user_code,
      verification_uri: data.verification_uri || data.verification_url,
      expires_in: data.expires_in,
      interval,
    })

    const deviceCode = data.device_code

    while (!pollAbort) {
      await wait(interval * 1000)
      if (pollAbort) break

      const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_id: cid,
          device_code: deviceCode,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        }),
      })
      const tokenData = await tokenRes.json()

      if (tokenData.access_token) {
        secrets.setSecret('github_token', tokenData.access_token)
        const user = await getUserWithToken(tokenData.access_token)
        onSuccess(user)
        return
      }

      const err = tokenData.error
      if (err === 'authorization_pending') continue
      if (err === 'slow_down') {
        interval += 5
        continue
      }
      if (err === 'expired_token') throw new Error('Device code expired. Try again.')
      if (err === 'access_denied') throw new Error('Authorization was denied.')
      throw new Error(tokenData.error_description || err || 'GitHub auth failed')
    }
  } catch (err) {
    onError(String(err?.message || err))
  }
}

async function listRepos() {
  const token = secrets.getSecret('github_token')
  if (!token) throw new Error('Not connected to GitHub.')
  const res = await fetch('https://api.github.com/user/repos?sort=updated&per_page=50', {
    headers: apiHeaders(token),
  })
  if (!res.ok) throw new Error(`Repo list failed (${res.status})`)
  const repos = await res.json()
  return repos.map((r) => ({
    fullName: r.full_name,
    owner: r.owner.login,
    name: r.name,
    defaultBranch: r.default_branch || 'main',
    private: Boolean(r.private),
  }))
}

function encodePath(p) {
  return String(p || '')
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/')
}

async function previewFile({ owner, repo, branch, path: filePath }) {
  const token = secrets.getSecret('github_token')
  if (!token) throw new Error('Not connected to GitHub.')
  const cleanPath = encodePath(filePath)
  if (!owner || !repo || !cleanPath) throw new Error('Owner, repo, and file path are required.')

  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath}?ref=${encodeURIComponent(branch || 'main')}`
  const res = await fetch(url, { headers: apiHeaders(token) })

  if (res.status === 404) {
    return { exists: false, sha: '', oldContent: '' }
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Preview failed (${res.status}): ${text.slice(0, 200)}`)
  }

  const data = await res.json()
  const oldContent = data.content
    ? Buffer.from(data.content, data.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8')
    : ''
  return { exists: true, sha: data.sha || '', oldContent }
}

async function commitFile({ owner, repo, branch, path: filePath, content, message }) {
  const token = secrets.getSecret('github_token')
  if (!token) throw new Error('Not connected to GitHub.')
  const cleanPath = encodePath(filePath)
  if (!owner || !repo || !cleanPath) throw new Error('Owner, repo, and file path are required.')
  if (typeof content !== 'string') throw new Error('Content is required.')

  const preview = await previewFile({ owner, repo, branch: branch || 'main', path: filePath })

  const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${cleanPath}`
  const body = {
    message: message || 'Update file via Dev Browser',
    content: Buffer.from(content, 'utf8').toString('base64'),
    ...(branch ? { branch } : {}),
    ...(preview.exists && preview.sha ? { sha: preview.sha } : {}),
  }

  const res = await fetch(url, {
    method: 'PUT',
    headers: apiHeaders(token),
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(`Commit failed (${res.status}): ${data.message || 'unknown error'}`)
  }

  return {
    ok: true,
    html_url: data.content?.html_url || '',
    commit_url: data.commit?.html_url || '',
  }
}

module.exports = {
  getPublicConfig,
  saveConfig,
  getUser,
  logout,
  cancelDeviceFlow,
  startDeviceFlow,
  listRepos,
  previewFile,
  commitFile,
}