const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const crypto = require('node:crypto')

const TAB_BAR_HEIGHT = 44
const NEWTAB_FILE = path.join(__dirname, '../renderer/newtab.html')
const ERROR_FILE = path.join(__dirname, '../renderer/error.html')
const MAX_TABS = 30

function safeHandle(ch, fn) { ipcMain.removeHandler(ch); ipcMain.handle(ch, fn) }
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }
function isNewTabUrl(url) { return typeof url === 'string' && url.startsWith('file:') && url.toLowerCase().includes('newtab.html') }
function isErrorUrl(url) { return typeof url === 'string' && url.startsWith('file:') && url.toLowerCase().includes('error.html') }

class TabManager {
  constructor(win, { settings, privacy, openPalette, onActiveChange }) {
    this.win = win
    this.settings = settings
    this.privacy = privacy
    this.openPalette = openPalette
    this.onActiveChange = onActiveChange
    this.tabs = new Map()
    this.activeId = null
    this.closedStack = []
    this.getSidebarWidth = () => 0
    this.saveTimer = null

    this.tabBar = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '../preload/tabbar.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    this.tabBar.setBackgroundColor(this.bg())
    win.contentView.addChildView(this.tabBar)
    this.tabBar.webContents.loadFile(path.join(__dirname, '../renderer/tabbar.html'))
    win.on('resize', () => this.layout())
    this.tabBar.webContents.on('before-input-event', (e, i) => this.handleShortcut(e, i))

    safeHandle('tabs:create', (_e, url) => this.addTab(url || null))
    safeHandle('tabs:create-private', () => this.addTab(null, { isPrivate: true }))
    safeHandle('tabs:reopen', () => this.reopen())
    safeHandle('tabs:activate', (_e, id) => this.activate(id))
    safeHandle('tabs:close', (_e, id) => this.close(id))
    safeHandle('tabs:duplicate', (_e, id) => this.duplicate(id))
    safeHandle('tabs:toggle-mute', (_e, id) => this.toggleMute(id))
    safeHandle('tabs:navigate', (_e, id, url) => this.navigate(id, url))
    safeHandle('tabs:navigate-input', (_e, id, value) => this.navigateInput(id, value))
    safeHandle('tabs:back', (_e, id) => this.back(id))
    safeHandle('tabs:forward', (_e, id) => this.forward(id))
    safeHandle('tabs:reload', (_e, id) => this.reload(id))
    safeHandle('tabs:zoom', (_e, id, dir) => this.zoom(id, dir))
    safeHandle('tabs:find-start', (_e, text, forward) => this.findStart(text, forward))
    safeHandle('tabs:find-stop', () => this.findStop())
    safeHandle('tabs:toggle-bookmark', () => this.toggleBookmarkActive())

    safeHandle('newtab:get-state', (e) => this.getNewTabStateFor(e.sender.id))
    safeHandle('newtab:submit', (e, payload) => this.newTabSubmit(e.sender.id, payload))
    safeHandle('newtab:open-url', (e, url) => { const rec = this.findByWc(e.sender.id); if (rec && url) rec.view.webContents.loadURL(url) })
    safeHandle('newtab:add-bookmark', (_e, payload) => this.settings.toggleBookmark(payload || {}))

    this.restoreOrCreateInitialTab()
    this.layout()
  }

  bg() { return this.settings.getTheme() === 'light' ? '#ffffff' : '#000000' }

  restoreOrCreateInitialTab() {
    const urls = this.settings.getLastSession()
    if (Array.isArray(urls) && urls.length > 0) {
      urls.forEach((url, idx) => {
        this.addTab(url, { focus: idx === urls.length - 1 })
      })
    } else {
      this.addTab(null)
    }
  }

  scheduleSessionSave() {
    clearTimeout(this.saveTimer)
    this.saveTimer = setTimeout(() => {
      const urls = []
      for (const rec of this.tabs.values()) {
        if (rec.isPrivate) continue
        const u = rec.view.webContents.getURL()
        if (/^https?:\/\//i.test(u)) urls.push(u)
      }
      this.settings.saveSession(urls)
    }, 800)
  }

  findByWc(id) { for (const rec of this.tabs.values()) if (rec.view.webContents.id === id) return rec; return null }

  getNewTabStateFor(wcId) {
    const rec = this.findByWc(wcId)
    return this.settings.getNewTabState({
      isPrivate: Boolean(rec?.isPrivate),
      blockedCount: this.privacy ? this.privacy.getState().blockedCount : 0,
    })
  }

  newTabSubmit(wcId, payload) {
    const rec = this.findByWc(wcId)
    if (!rec) return { target: null }
    const input = typeof payload === 'string' ? payload : payload?.input
    const engine = typeof payload === 'object' ? payload?.engine : undefined
    const target = this.settings.resolveInput(input, { isPrivate: Boolean(rec.isPrivate), engineId: engine })
    if (target) rec.view.webContents.loadURL(target)
    return { target }
  }

  handleShortcut(event, input) {
    if (input.type !== 'keyDown') return
    const mod = input.control || input.meta
    if (!mod) return
    const key = String(input.key || '').toLowerCase()

    if (key === 't' && input.shift) { event.preventDefault(); this.reopen(); return }
    if (key === 't') { event.preventDefault(); this.addTab(null); return }
    if (key === 'w' && this.activeId) { event.preventDefault(); this.close(this.activeId); return }
    if (key === 'l') { event.preventDefault(); this.tabBar.webContents.focus(); this.tabBar.webContents.send('tabs:focus-omnibox'); return }
    if (key === 'k') { event.preventDefault(); if (this.openPalette) this.openPalette(); return }
    if (key === 'd') { event.preventDefault(); this.toggleBookmarkActive(); return }
    if (key === 'f') { event.preventDefault(); this.tabBar.webContents.send('tabs:open-find'); return }
    if (key === '=' || key === '+') { event.preventDefault(); this.zoom(this.activeId, 'in'); return }
    if (key === '-') { event.preventDefault(); this.zoom(this.activeId, 'out'); return }
    if (key === '0') { event.preventDefault(); this.zoom(this.activeId, 'reset'); return }
  }

  addTab(url, { isPrivate = false, focus = true } = {}) {
    if (this.tabs.size >= MAX_TABS) {
      const victim = [...this.tabs.entries()].find(([id, rec]) => id !== this.activeId && !rec.isPrivate)
      if (victim) this.close(victim[0], { skipClosedStack: true })
    }

    const id = crypto.randomUUID()
    const webPreferences = {
      preload: path.join(__dirname, '../preload/newtab.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...(isPrivate ? { partition: 'private' } : {}),
    }

    const view = new WebContentsView({ webPreferences })
    view.setBackgroundColor(this.bg())
    const rec = { id, view, isPrivate, muted: false, isErrorPage: false, errorTarget: '' }

    view.webContents.setWindowOpenHandler(({ url: targetUrl, disposition }) => {
      if (!targetUrl || targetUrl === 'about:blank') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            backgroundColor: this.bg(),
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              ...(isPrivate ? { partition: 'private' } : {}),
            },
          },
        }
      }
      const isAuthPopup =
        disposition === 'new-window' ||
        /accounts\.google\.com|accounts\.youtube\.com|login\.microsoftonline\.com|github\.com\/login\/oauth/i.test(targetUrl)
      if (isAuthPopup) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            autoHideMenuBar: true,
            backgroundColor: this.bg(),
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              ...(isPrivate ? { partition: 'private' } : {}),
            },
          },
        }
      }
      this.addTab(targetUrl, { isPrivate })
      return { action: 'deny' }
    })

    view.webContents.on('before-input-event', (e, i) => this.handleShortcut(e, i))

    if (url) view.webContents.loadURL(url)
    else view.webContents.loadFile(NEWTAB_FILE)

    const recordHistory = () => {
      if (isPrivate) return
      const u = view.webContents.getURL()
      if (/^https?:\/\//i.test(u)) {
        this.settings.addHistory({ title: view.webContents.getTitle(), url: u })
      }
      this.scheduleSessionSave()
    }

    view.webContents.on('page-title-updated', () => { recordHistory(); this.emit() })
    view.webContents.on('did-navigate', () => { rec.isErrorPage = false; recordHistory(); this.emit() })
    view.webContents.on('did-navigate-in-page', () => this.emit())
    view.webContents.on('did-finish-load', () => this.emit())
    view.webContents.on('audio-state-changed', () => this.emit())

    view.webContents.on('did-fail-load', (_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return
      if (!validatedURL || validatedURL.startsWith('file://') || validatedURL.startsWith('chrome-error://')) return
      rec.isErrorPage = true
      rec.errorTarget = validatedURL
      this.showErrorPage(rec, errorCode, errorDescription, validatedURL)
    })

    view.webContents.on('found-in-page', (_e, result) => {
      if (!this.tabBar.webContents.isDestroyed()) {
        this.tabBar.webContents.send('tabs:find-result', {
          activeMatchOrdinal: result.activeMatchOrdinal || 0,
          matches: result.matches || 0,
        })
      }
    })

    this.win.contentView.addChildView(view)
    this.tabs.set(id, rec)
    this.activate(id, focus)
    this.scheduleSessionSave()
    return id
  }

  showErrorPage(rec, code, desc, targetUrl) {
    const qs = new URLSearchParams({
      code: String(code || ''),
      desc: String(desc || 'Could not load page'),
      url: String(targetUrl || ''),
      theme: this.settings.getTheme(),
    }).toString()
    rec.view.webContents.loadFile(ERROR_FILE, { search: `?${qs}` }).catch(() => {})
  }

  activate(id, focus = true) {
    if (!this.tabs.has(id)) return
    this.activeId = id
    this.layout()
    this.emit()
    if (focus) {
      const rec = this.tabs.get(id)
      if (rec) rec.view.webContents.focus()
    }
  }

  focusActive() {
    const rec = this.activeId ? this.tabs.get(this.activeId) : null
    if (rec) rec.view.webContents.focus()
  }

  close(id, { skipClosedStack = false } = {}) {
    const rec = this.tabs.get(id)
    if (!rec) return
    if (!skipClosedStack) {
      const u = rec.view.webContents.getURL()
      if (u && /^https?:\/\//i.test(u)) {
        this.closedStack.unshift({ url: u, isPrivate: rec.isPrivate })
        if (this.closedStack.length > 20) this.closedStack.length = 20
      }
    }
    this.tabs.delete(id)
    this.win.contentView.removeChildView(rec.view)
    rec.view.webContents.close()
    if (this.activeId === id) {
      const next = this.tabs.keys().next()
      this.activeId = next.done ? null : next.value
    }
    if (this.tabs.size === 0) {
      this.addTab(null)
      return
    }
    this.layout()
    this.emit()
    this.scheduleSessionSave()
  }

  reopen() {
    const entry = this.closedStack.shift()
    if (!entry) return null
    return this.addTab(entry.url, { isPrivate: entry.isPrivate })
  }

  duplicate(id) {
    const rec = this.tabs.get(id)
    if (!rec) return
    const u = rec.view.webContents.getURL()
    if (u) this.addTab(u, { isPrivate: rec.isPrivate })
  }

  toggleMute(id) {
    const rec = this.tabs.get(id)
    if (!rec) return
    rec.muted = !rec.muted
    rec.view.webContents.setAudioMuted(rec.muted)
    this.emit()
  }

  navigate(id, url) {
    const rec = this.tabs.get(id)
    if (rec && url) rec.view.webContents.loadURL(url)
  }

  navigateInput(id, value) {
    const rec = this.tabs.get(id)
    if (!rec) return
    const target = this.settings.resolveInput(value, { isPrivate: rec.isPrivate })
    if (target) rec.view.webContents.loadURL(target)
  }

  back(id) {
    const rec = this.tabs.get(id)
    if (rec && rec.view.webContents.navigationHistory.canGoBack()) rec.view.webContents.navigationHistory.goBack()
  }

  forward(id) {
    const rec = this.tabs.get(id)
    if (rec && rec.view.webContents.navigationHistory.canGoForward()) rec.view.webContents.navigationHistory.goForward()
  }

  reload(id) { const rec = this.tabs.get(id); if (rec) rec.view.webContents.reload() }
  reloadActive() { if (this.activeId) this.reload(this.activeId) }

  zoom(id, dir) {
    const rec = this.tabs.get(id)
    if (!rec) return
    const wc = rec.view.webContents
    let level = wc.getZoomLevel()
    if (dir === 'reset') level = 0
    else if (dir === 'in') level = Math.min(3, level + 0.5)
    else if (dir === 'out') level = Math.max(-3, level - 0.5)
    wc.setZoomLevel(level)
    this.emit()
  }

  findStart(text, forward = true) {
    const rec = this.activeId ? this.tabs.get(this.activeId) : null
    if (!rec) return
    const q = String(text || '')
    if (!q) {
      rec.view.webContents.stopFindInPage('clearSelection')
      return
    }
    rec.view.webContents.findInPage(q, { forward: Boolean(forward), findNext: false })
  }

  findStop() {
    const rec = this.activeId ? this.tabs.get(this.activeId) : null
    if (rec) rec.view.webContents.stopFindInPage('clearSelection')
  }

  toggleBookmarkActive() {
    const info = this.getActiveInfo()
    if (!info.id || !/^https?:\/\//i.test(info.url)) return { bookmarked: false }
    const res = this.settings.toggleBookmark({ title: info.title, url: info.url })
    this.emit()
    this.broadcastNewTabState()
    return res
  }

  getTabsState() {
    return [...this.tabs.values()].map((rec) => ({
      id: rec.id,
      title: rec.view.webContents.getTitle() || (rec.isPrivate ? 'Private Tab' : 'New Tab'),
      url: rec.view.webContents.getURL(),
      isPrivate: rec.isPrivate,
      audible: rec.view.webContents.isCurrentlyAudible(),
      muted: rec.muted,
    }))
  }

  getActiveInfo() {
    const rec = this.activeId ? this.tabs.get(this.activeId) : null
    const view = rec?.view
    const url = view ? view.webContents.getURL() : ''
    const isPrivate = Boolean(rec?.isPrivate)
    const engine = this.settings.getEngineForTab(isPrivate)
    return {
      id: this.activeId,
      url,
      title: view ? view.webContents.getTitle() : '',
      host: hostOf(url),
      isPrivate,
      bookmarked: Boolean(url && /^https?:\/\//i.test(url) && this.settings.isBookmarked(url)),
      engineName: engine.name,
      placeholder: `${isPrivate ? 'Private · ' : ''}Search with ${engine.name} or enter URL (Ctrl+L)`,
    }
  }

  layout() {
    if (this.win.isDestroyed()) return
    const { width, height } = this.win.getContentBounds()
    const sidebarWidth = this.getSidebarWidth()
    const contentWidth = Math.max(0, width - sidebarWidth)
    this.tabBar.setBounds({ x: 0, y: 0, width, height: TAB_BAR_HEIGHT })
    for (const [id, rec] of this.tabs) {
      if (id === this.activeId) {
        rec.view.setBounds({ x: 0, y: TAB_BAR_HEIGHT, width: contentWidth, height: Math.max(0, height - TAB_BAR_HEIGHT) })
        rec.view.setVisible(true)
      } else {
        rec.view.setVisible(false)
      }
    }
  }

  emit() {
    if (!this.tabBar.webContents.isDestroyed()) {
      const activeRec = this.activeId ? this.tabs.get(this.activeId) : null
      const activeView = activeRec?.view
      const info = this.getActiveInfo()
      this.tabBar.webContents.send('tabs:updated', {
        activeId: this.activeId,
        tabs: this.getTabsState(),
        canGoBack: activeView ? activeView.webContents.navigationHistory.canGoBack() : false,
        canGoForward: activeView ? activeView.webContents.navigationHistory.canGoForward() : false,
        bookmarked: info.bookmarked,
        activeIsPrivate: info.isPrivate,
        placeholder: info.placeholder,
        theme: this.settings.getTheme(),
      })
    }
    if (this.onActiveChange) this.onActiveChange(this.getActiveInfo())
  }

  broadcastNewTabState() {
    const count = this.privacy ? this.privacy.getState().blockedCount : 0
    for (const rec of this.tabs.values()) {
      const url = rec.view.webContents.getURL()
      if (!isNewTabUrl(url)) continue
      const state = this.settings.getNewTabState({ isPrivate: rec.isPrivate, blockedCount: count })
      rec.view.webContents.send('newtab:state-changed', state)
    }
  }

  onSettingsChanged(reason) {
    if (reason === 'history') return
    this.emit()
    this.broadcastNewTabState()
  }

  setTheme(theme) {
    const bg = theme === 'light' ? '#ffffff' : '#000000'
    this.tabBar.setBackgroundColor(bg)
    for (const rec of this.tabs.values()) rec.view.setBackgroundColor(bg)
    if (!this.tabBar.webContents.isDestroyed()) this.tabBar.webContents.send('theme:changed', theme)
    this.emit()
  }

  destroy() {
    clearTimeout(this.saveTimer)
    for (const rec of this.tabs.values()) rec.view.webContents.close()
    this.tabs.clear()
    if (!this.tabBar.webContents.isDestroyed()) this.tabBar.webContents.close()
  }
}

module.exports = { TabManager, TAB_BAR_HEIGHT, isNewTabUrl }