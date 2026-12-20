const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const secrets = require('./secrets')

function configPath() {
  return path.join(app.getPath('userData'), 'deployments-config.json')
}

function loadConfig() {
  try {
    const p = configPath()
    if (!fs.existsSync(p)) return { vercelTeamId: '' }
    return { vercelTeamId: '', ...JSON.parse(fs.readFileSync(p, 'utf8')) }
  } catch {
    return { vercelTeamId: '' }
  }
}

function saveNonSecretConfig({ vercelTeamId }) {
  const next = { vercelTeamId: String(vercelTeamId || '').trim() }
  fs.mkdirSync(path.dirname(configPath()), { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf8')
}

function getPublicConfig() {
  const cfg = loadConfig()
  return {
    hasVercel: secrets.hasSecret('vercel_token'),
    hasNetlify: secrets.hasSecret('netlify_token'),
    vercelTeamId: cfg.vercelTeamId || '',
  }
}

function saveConfig({ vercelToken, netlifyToken, vercelTeamId }) {
  if (typeof vercelToken === 'string' && vercelToken.trim()) {
    secrets.setSecret('vercel_token', vercelToken)
  }
  if (typeof netlifyToken === 'string' && netlifyToken.trim()) {
    secrets.setSecret('netlify_token', netlifyToken)
  }
  if (typeof vercelTeamId === 'string') {
    saveNonSecretConfig({ vercelTeamId })
  }
  return getPublicConfig()
}

function clearTokens() {
  secrets.deleteSecret('vercel_token')
  secrets.deleteSecret('netlify_token')
  return getPublicConfig()
}

async function fetchVercel() {
  const token = secrets.getSecret('vercel_token')
  if (!token) return []
  const cfg = loadConfig()
  const qs = new URLSearchParams({ limit: '25' })
  if (cfg.vercelTeamId) qs.set('teamId', cfg.vercelTeamId)

  const res = await fetch(`https://api.vercel.com/v6/deployments?${qs.toString()}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Vercel failed (${res.status}): ${text.slice(0, 160)}`)
  }
  const data = await res.json()
  const list = data.deployments || []
  return list.map((d) => ({
    id: d.uid || d.id,
    platform: 'vercel',
    project: d.name || 'vercel-project',
    url: d.url ? `https://${d.url}` : '',
    state: d.state || 'UNKNOWN',
    branch: d.meta?.githubCommitRef || '',
    target: d.target || 'preview',
    createdAt: d.createdAt || d.created || Date.now(),
  }))
}

async function fetchNetlify() {
  const token = secrets.getSecret('netlify_token')
  if (!token) return []
  const res = await fetch('https://api.netlify.com/api/v1/sites?per_page=20', {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Netlify failed (${res.status}): ${text.slice(0, 160)}`)
  }
  const sites = await res.json()
  const results = []

  for (const site of sites.slice(0, 10)) {
    const pub = site.published_deploy
    if (pub) {
      results.push({
        id: pub.id,
        platform: 'netlify',
        project: site.name || 'netlify-site',
        url: pub.ssl_url || pub.url || site.ssl_url || site.url || '',
        state: pub.state || 'ready',
        branch: pub.branch || '',
        target: 'production',
        createdAt: new Date(pub.created_at || pub.published_at || Date.now()).getTime(),
      })
    }
  }
  return results
}

async function listDeployments() {
  const [v, n] = await Promise.allSettled([fetchVercel(), fetchNetlify()])
  const items = []
  const errors = []

  if (v.status === 'fulfilled') items.push(...v.value)
  else if (secrets.hasSecret('vercel_token')) errors.push(v.reason?.message || 'Vercel error')

  if (n.status === 'fulfilled') items.push(...n.value)
  else if (secrets.hasSecret('netlify_token')) errors.push(n.reason?.message || 'Netlify error')

  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
  return { items, errors }
}

module.exports = {
  getPublicConfig,
  saveConfig,
  clearTokens,
  listDeployments,
}