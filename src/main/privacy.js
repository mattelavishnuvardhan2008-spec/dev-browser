const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const FALLBACK_AD_HOSTS = [
  'doubleclick.net',
  'googlesyndication.com',
  'google-analytics.com',
  'googletagmanager.com',
  'adservice.google.com',
  'amazon-adsystem.com',
  'facebook.net',
  'scorecardresearch.com',
  'criteo.com',
  'outbrain.com',
  'taboola.com',
  'hotjar.com',
  'mixpanel.com',
  'segment.io',
  'amplitude.com',
]

function settingsPath() {
  return path.join(app.getPath('userData'), 'privacy.json')
}

function mapType(resourceType) {
  const map = {
    mainFrame: 'main_frame',
    subFrame: 'sub_frame',
    stylesheet: 'stylesheet',
    script: 'script',
    image: 'image',
    font: 'font',
    object: 'object',
    xhr: 'xmlhttprequest',
    ping: 'ping',
    media: 'media',
    webSocket: 'websocket',
  }
  return map[resourceType] || 'other'
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

class PrivacyManager {
  constructor(session, onStatsChange) {
    this.session = session
    this.onStatsChange = onStatsChange
    this.blockedCount = 0
    this.blocker = null
    this.settings = {
      adblockEnabled: true,
      gpcEnabled: true,
      dntEnabled: true,
      allowlist: [],
    }
    this.load()
    this.setupHeaders()
    this.setupAdblock()
  }

  load() {
    try {
      const p = settingsPath()
      if (fs.existsSync(p)) {
        this.settings = { ...this.settings, ...JSON.parse(fs.readFileSync(p, 'utf8')) }
      }
    } catch {
      // keep defaults
    }
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(settingsPath()), { recursive: true })
      fs.writeFileSync(settingsPath(), JSON.stringify(this.settings, null, 2), 'utf8')
    } catch {
      // ignore
    }
  }

  setupHeaders() {
    this.session.webRequest.onBeforeSendHeaders((details, callback) => {
      const headers = { ...details.requestHeaders }
      if (this.settings.gpcEnabled) headers['Sec-GPC'] = '1'
      if (this.settings.dntEnabled) headers['DNT'] = '1'
      callback({ requestHeaders: headers })
    })
  }

  isAllowed(host) {
    if (!host) return false
    return (this.settings.allowlist || []).some(
      (allowed) => host === allowed || host.endsWith('.' + allowed)
    )
  }

  bumpBlocked() {
    this.blockedCount += 1
    if (this.onStatsChange) this.onStatsChange(this.getState())
  }

  async setupAdblock() {
    try {
      const { ElectronBlocker } = require('@ghostery/adblocker-electron')
      const { Request } = require('@ghostery/adblocker')
      const fetchFn = global.fetch || require('cross-fetch')
      const blocker = await Promise.race([
        ElectronBlocker.fromPrebuiltAdsAndTracking(fetchFn),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 12000)),
      ])
      this.blocker = blocker
      this.Request = Request
    } catch {
      this.blocker = null
    }

    this.session.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, (details, callback) => {
      if (!this.settings.adblockEnabled) return callback({})

      const url = details.url || ''
      if (
        url.startsWith('devtools://') ||
        url.startsWith('chrome-extension://') ||
        url.startsWith('file://')
      ) {
        return callback({})
      }

      const host = hostOf(url)
      const sourceHost = hostOf(details.referrer || '')
      if (this.isAllowed(host) || this.isAllowed(sourceHost)) {
        return callback({})
      }

      if (this.blocker) {
        try {
          const request = this.Request
            ? this.Request.fromRawDetails({
                type: details.resourceType,
                url,
                sourceUrl: details.referrer || '',
              })
            : {
                type: mapType(details.resourceType),
                url,
                sourceUrl: details.referrer || '',
              }

          const matched = this.blocker.match(request)
          // Only cancel when the engine actually matched a filter
          if (matched && matched.match) {
            this.bumpBlocked()
            if (matched.redirect) return callback({ redirectURL: matched.redirect })
            return callback({ cancel: true })
          }
          return callback({})
        } catch {
          // fall through to fallback list
        }
      }

      if (FALLBACK_AD_HOSTS.some((h) => host === h || host.endsWith('.' + h))) {
        this.bumpBlocked()
        return callback({ cancel: true })
      }

      callback({})
    })
  }

  getState() {
    return {
      ...this.settings,
      blockedCount: this.blockedCount,
    }
  }

  updateSettings(partial) {
    if (typeof partial.adblockEnabled === 'boolean') {
      this.settings.adblockEnabled = partial.adblockEnabled
    }
    if (typeof partial.gpcEnabled === 'boolean') {
      this.settings.gpcEnabled = partial.gpcEnabled
    }
    if (typeof partial.dntEnabled === 'boolean') {
      this.settings.dntEnabled = partial.dntEnabled
    }
    this.save()
    if (this.onStatsChange) this.onStatsChange(this.getState())
    return this.getState()
  }

  toggleAllowlist(host) {
    const clean = hostOf(host ? `https://${host}` : '') || String(host || '').trim()
    if (!clean) return this.getState()
    const list = new Set(this.settings.allowlist || [])
    if (list.has(clean)) list.delete(clean)
    else list.add(clean)
    this.settings.allowlist = [...list]
    this.save()
    if (this.onStatsChange) this.onStatsChange(this.getState())
    return this.getState()
  }

  isAllowlisted(host) {
    return this.isAllowed(hostOf(host ? `https://${host}` : '') || host)
  }

  async clearBrowsingData() {
    await this.session.clearStorageData()
    await this.session.clearCache()
    return { ok: true }
  }

  destroy() {
    try {
      this.session.webRequest.onBeforeRequest(null)
      this.session.webRequest.onBeforeSendHeaders(null)
    } catch {
      // ignore
    }
  }
}

module.exports = { PrivacyManager }