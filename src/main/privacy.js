const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const FALLBACK_AD_HOSTS = [
  'doubleclick.net', 'googlesyndication.com', 'google-analytics.com', 'googletagmanager.com',
  'adservice.google.com', 'amazon-adsystem.com', 'facebook.net', 'scorecardresearch.com',
  'criteo.com', 'outbrain.com', 'taboola.com', 'hotjar.com', 'mixpanel.com', 'segment.io', 'amplitude.com',
]

function settingsPath() { return path.join(app.getPath('userData'), 'privacy.json') }
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }

class PrivacyManager {
  constructor(defaultSession, onStatsChange) {
    this.sessions = new Set()
    this.onStatsChange = onStatsChange
    this.blockedCount = 0
    this.blocker = null
    this.Request = null
    this.filterStatus = { updatedAt: 0, error: '', loading: false }
    this.settings = { adblockEnabled: true, gpcEnabled: true, dntEnabled: true, allowlist: [] }
    this.load()
    this.attachSession(defaultSession)
    this.initBlocker()
  }

  load() {
    try {
      const p = settingsPath()
      if (fs.existsSync(p)) this.settings = { ...this.settings, ...JSON.parse(fs.readFileSync(p, 'utf8')) }
    } catch {}
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(settingsPath()), { recursive: true })
      fs.writeFileSync(settingsPath(), JSON.stringify(this.settings, null, 2), 'utf8')
    } catch {}
  }

  attachSession(ses) {
    if (!ses || this.sessions.has(ses)) return
    this.sessions.add(ses)

    ses.webRequest.onBeforeSendHeaders((details, cb) => {
      const headers = { ...details.requestHeaders }
      if (this.settings.gpcEnabled) headers['Sec-GPC'] = '1'
      if (this.settings.dntEnabled) headers['DNT'] = '1'
      cb({ requestHeaders: headers })
    })

    ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, cb) => {
      if (!this.settings.adblockEnabled) return cb({})
      const url = details.url || ''
      if (url.startsWith('devtools://') || url.startsWith('chrome-extension://') || url.startsWith('file://')) return cb({})
      if (details.resourceType === 'mainFrame') return cb({})

      const host = hostOf(url)
      const sourceHost = hostOf(details.referrer || '')
      if (this.isAllowed(host) || this.isAllowed(sourceHost)) return cb({})

      if (this.blocker && this.Request) {
        try {
          const req = this.Request.fromRawDetails({
            type: details.resourceType,
            url,
            sourceUrl: details.referrer || '',
          })
          const matched = this.blocker.match(req)
          if (matched && matched.match) {
            this.bumpBlocked()
            if (matched.redirect) return cb({ redirectURL: matched.redirect })
            return cb({ cancel: true })
          }
          return cb({})
        } catch {}
      }

      if (FALLBACK_AD_HOSTS.some((h) => host === h || host.endsWith('.' + h))) {
        this.bumpBlocked()
        return cb({ cancel: true })
      }
      cb({})
    })
  }

  async initBlocker() {
    this.filterStatus = { ...this.filterStatus, loading: true, error: '' }
    try {
      const { ElectronBlocker } = require('@ghostery/adblocker-electron')
      const fetchFn = global.fetch || require('cross-fetch')
      const blocker = await Promise.race([
        ElectronBlocker.fromPrebuiltAdsAndTracking(fetchFn),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 15000)),
      ])
      this.blocker = blocker
      try { this.Request = require('@ghostery/adblocker').Request } catch { this.Request = null }
      this.filterStatus = { updatedAt: Date.now(), error: '', loading: false }
    } catch (err) {
      this.filterStatus = { ...this.filterStatus, loading: false, error: String(err?.message || err) }
    }
    if (this.onStatsChange) this.onStatsChange(this.getState())
  }

  async refreshFilters() {
    await this.initBlocker()
    return this.getFilterStatus()
  }

  getFilterStatus() { return { ...this.filterStatus } }

  isAllowed(host) {
    if (!host) return false
    return (this.settings.allowlist || []).some((a) => host === a || host.endsWith('.' + a))
  }

  bumpBlocked() {
    this.blockedCount += 1
    if (this.onStatsChange) this.onStatsChange(this.getState())
  }

  getState() {
    return {
      ...this.settings,
      blockedCount: this.blockedCount,
      filterStatus: this.getFilterStatus(),
    }
  }

  updateSettings(partial = {}) {
    if (typeof partial.adblockEnabled === 'boolean') this.settings.adblockEnabled = partial.adblockEnabled
    if (typeof partial.gpcEnabled === 'boolean') this.settings.gpcEnabled = partial.gpcEnabled
    if (typeof partial.dntEnabled === 'boolean') this.settings.dntEnabled = partial.dntEnabled
    this.save()
    if (this.onStatsChange) this.onStatsChange(this.getState())
    return this.getState()
  }

  toggleAllowlist(host) {
    const clean = hostOf(host ? `https://${host}` : '') || String(host || '').trim()
    if (!clean) return this.getState()
    const set = new Set(this.settings.allowlist || [])
    if (set.has(clean)) set.delete(clean)
    else set.add(clean)
    this.settings.allowlist = [...set]
    this.save()
    if (this.onStatsChange) this.onStatsChange(this.getState())
    return this.getState()
  }

  isAllowlisted(host) { return this.isAllowed(hostOf(host ? `https://${host}` : '') || host) }

  async clearBrowsingData() {
    for (const ses of this.sessions) {
      try {
        await ses.clearStorageData()
        await ses.clearCache()
      } catch {}
    }
    return { ok: true }
  }

  destroy() {
    for (const ses of this.sessions) {
      try {
        ses.webRequest.onBeforeRequest(null)
        ses.webRequest.onBeforeSendHeaders(null)
      } catch {}
    }
    this.sessions.clear()
  }
}

module.exports = { PrivacyManager }