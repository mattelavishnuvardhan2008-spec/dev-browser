const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')

const SEARCH_ENGINES = {
  brave: { id: 'brave', name: 'Brave Search', searchUrl: 'https://search.brave.com/search?q=' },
  google: { id: 'google', name: 'Google', searchUrl: 'https://www.google.com/search?q=' },
  bing: { id: 'bing', name: 'Microsoft Bing', searchUrl: 'https://www.bing.com/search?q=' },
  duckduckgo: { id: 'duckduckgo', name: 'DuckDuckGo', searchUrl: 'https://duckduckgo.com/?q=' },
  startpage: { id: 'startpage', name: 'Startpage', searchUrl: 'https://www.startpage.com/sp/search?query=' },
  yahoo: { id: 'yahoo', name: 'Yahoo!', searchUrl: 'https://search.yahoo.com/search?p=' },
}
const BANGS = {
  '!gh': 'https://github.com/search?q=',
  '!so': 'https://stackoverflow.com/search?q=',
  '!mdn': 'https://developer.mozilla.org/en-US/search?q=',
  '!npm': 'https://www.npmjs.com/search?q=',
}

class SettingsManager {
  constructor() {
    this.state = {
      theme: 'dark',
      searchEngine: 'brave',
      privateSearchEngine: 'startpage',
      autoUpdate: true,
      bookmarks: [],
      history: [],
      lastSession: [],
    }
    this.onChange = null
    this.load()
  }

  filePath() { return path.join(app.getPath('userData'), 'settings.json') }

  load() {
    try {
      const p = this.filePath()
      if (!fs.existsSync(p)) return
      const raw = JSON.parse(fs.readFileSync(p, 'utf8'))
      this.state = {
        ...this.state,
        ...raw,
        bookmarks: Array.isArray(raw.bookmarks) ? raw.bookmarks : [],
        history: Array.isArray(raw.history) ? raw.history : [],
        lastSession: Array.isArray(raw.lastSession) ? raw.lastSession : [],
      }
    } catch {}
  }

  save() {
    try {
      fs.mkdirSync(path.dirname(this.filePath()), { recursive: true })
      fs.writeFileSync(this.filePath(), JSON.stringify(this.state, null, 2), 'utf8')
    } catch {}
  }

  emit(reason = 'settings') { if (this.onChange) this.onChange(this.getState(), reason) }
  getTheme() { return this.state.theme === 'light' ? 'light' : 'dark' }
  getEngine(id) { return SEARCH_ENGINES[id] || SEARCH_ENGINES.brave }
  getEngineForTab(isPrivate) {
    return this.getEngine(isPrivate ? this.state.privateSearchEngine : this.state.searchEngine)
  }

  getState() {
    return {
      theme: this.getTheme(),
      searchEngine: this.state.searchEngine,
      privateSearchEngine: this.state.privateSearchEngine,
      autoUpdate: Boolean(this.state.autoUpdate),
      searchEngines: Object.values(SEARCH_ENGINES),
      version: app.getVersion(),
    }
  }

  update(partial = {}) {
    if (partial.theme === 'dark' || partial.theme === 'light') this.state.theme = partial.theme
    if (partial.searchEngine && SEARCH_ENGINES[partial.searchEngine]) this.state.searchEngine = partial.searchEngine
    if (partial.privateSearchEngine && SEARCH_ENGINES[partial.privateSearchEngine]) this.state.privateSearchEngine = partial.privateSearchEngine
    if (typeof partial.autoUpdate === 'boolean') this.state.autoUpdate = partial.autoUpdate
    this.save()
    this.emit('settings')
    return this.getState()
  }

  getLastSession() { return Array.isArray(this.state.lastSession) ? this.state.lastSession.slice() : [] }

  saveSession(urls = []) {
    const clean = (Array.isArray(urls) ? urls : [])
      .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u))
      .slice(0, 20)
    this.state.lastSession = clean
    this.save()
  }

  resolveInput(input, { isPrivate = false, engineId } = {}) {
    const text = String(input || '').trim()
    if (!text) return null
    const bang = text.match(/^(![a-z0-9]+)\s+(.+)$/i)
    if (bang && BANGS[bang[1].toLowerCase()]) return BANGS[bang[1].toLowerCase()] + encodeURIComponent(bang[2])
    if (/^https?:\/\//i.test(text) || /^file:\/\//i.test(text)) return text
    if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/.*)?$/i.test(text)) return 'http://' + text
    if (/^[^\s]+\.[^\s]+$/.test(text)) return 'https://' + text
    const engine = engineId && SEARCH_ENGINES[engineId] ? SEARCH_ENGINES[engineId] : this.getEngineForTab(isPrivate)
    return engine.searchUrl + encodeURIComponent(text)
  }

  getBookmarks() { return this.state.bookmarks.slice() }
  getHistory() { return this.state.history.slice() }
  isBookmarked(url) { return Boolean(url && this.state.bookmarks.some((b) => b.url === url)) }

  addBookmark({ title, url } = {}) {
    const cleanUrl = String(url || '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return { added: false, bookmarked: false, bookmarks: this.getBookmarks() }
    const cleanTitle = String(title || cleanUrl).trim() || cleanUrl
    const existing = this.state.bookmarks.find((b) => b.url === cleanUrl)
    if (existing) existing.title = cleanTitle
    else this.state.bookmarks.unshift({ id: crypto.randomUUID(), title: cleanTitle, url: cleanUrl, createdAt: Date.now() })
    this.save(); this.emit('bookmarks')
    return { added: true, bookmarked: true, bookmarks: this.getBookmarks() }
  }

  toggleBookmark({ title, url } = {}) {
    const cleanUrl = String(url || '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return { bookmarked: false, bookmarks: this.getBookmarks() }
    const idx = this.state.bookmarks.findIndex((b) => b.url === cleanUrl)
    if (idx >= 0) {
      this.state.bookmarks.splice(idx, 1)
      this.save(); this.emit('bookmarks')
      return { bookmarked: false, bookmarks: this.getBookmarks() }
    }
    const cleanTitle = String(title || cleanUrl).trim() || cleanUrl
    this.state.bookmarks.unshift({ id: crypto.randomUUID(), title: cleanTitle, url: cleanUrl, createdAt: Date.now() })
    this.save(); this.emit('bookmarks')
    return { bookmarked: true, bookmarks: this.getBookmarks() }
  }

  removeBookmark(idOrUrl) {
    this.state.bookmarks = this.state.bookmarks.filter((b) => b.id !== idOrUrl && b.url !== idOrUrl)
    this.save(); this.emit('bookmarks')
    return this.getBookmarks()
  }

  addHistory({ title, url } = {}) {
    const cleanUrl = String(url || '').trim()
    if (!/^https?:\/\//i.test(cleanUrl)) return false
    const cleanTitle = String(title || cleanUrl).trim() || cleanUrl
    const now = Date.now()
    const list = this.state.history
    if (list.length && list[0].url === cleanUrl) {
      list[0].title = cleanTitle
      list[0].visitedAt = now
    } else {
      list.unshift({ id: crypto.randomUUID(), title: cleanTitle, url: cleanUrl, visitedAt: now })
      if (list.length > 500) list.length = 500
    }
    this.save(); this.emit('history')
    return true
  }

  removeHistory(id) {
    this.state.history = this.state.history.filter((h) => h.id !== id)
    this.save(); this.emit('history')
    return this.getHistory()
  }

  clearHistory() {
    this.state.history = []
    this.save(); this.emit('history')
    return []
  }

  getNewTabState({ isPrivate = false, blockedCount = 0 } = {}) {
    const engine = this.getEngineForTab(isPrivate)
    return {
      theme: this.getTheme(),
      isPrivate,
      engine: engine.id,
      engineName: engine.name,
      engines: Object.values(SEARCH_ENGINES),
      bookmarks: this.state.bookmarks.slice(0, 12),
      blockedCount,
      version: app.getVersion(),
    }
  }
}

module.exports = { SettingsManager, SEARCH_ENGINES, BANGS }