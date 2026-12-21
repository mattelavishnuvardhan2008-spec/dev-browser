const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const crypto = require('node:crypto')

const TAB_BAR_HEIGHT = 44
const NEWTAB_FILE = path.join(__dirname, '../renderer/newtab.html')
function safeHandle(ch, fn) { ipcMain.removeHandler(ch); ipcMain.handle(ch, fn) }
function hostOf(url) { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }
function isNewTabUrl(url) { return typeof url === 'string' && url.startsWith('file:') && url.toLowerCase().includes('newtab.html') }

class TabManager {
  constructor(win, { settings, privacy, openPalette, onActiveChange }) {
    this.win = win
    this.settings = settings
    this.privacy = privacy
    this.openPalette = openPalette
    this.onActiveChange = onActiveChange
    this.tabs = new Map()
    this.activeId = null
    this.getSidebarWidth = () => 0

    this.tabBar = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '../preload/tabbar.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true,
      },
    })
    this.tabBar.setBackgroundColor(this.bg())
    win.contentView.addChildView(this.tabBar)
    this.tabBar.webContents.loadFile(path.join(__dirname, '../renderer/tabbar.html'))
    win.on('resize', () => this.layout())
    this.tabBar.webContents.on('before-input-event', (e, i) => this.handleShortcut(e, i))

    safeHandle('tabs:create', (_e, url) => this.addTab(url || null))
    safeHandle('tabs:create-private', () => this.addTab(null, { isPrivate: true }))
    safeHandle('tabs:activate', (_e, id) => this.activate(id))
    safeHandle('tabs:close', (_e, id) => this.close(id))
    safeHandle('tabs:navigate', (_e, id, url) => this.navigate(id, url))
    safeHandle('tabs:navigate-input', (_e, id, value) => this.navigateInput(id, value))
    safeHandle('tabs:back', (_e, id) => this.back(id))
    safeHandle('tabs:forward', (_e, id) => this.forward(id))
    safeHandle('tabs:reload', (_e, id) => this.reload(id))
    safeHandle('tabs:toggle-bookmark', () => this.toggleBookmarkActive())
    safeHandle('newtab:get-state', (e) => this.getNewTabStateFor(e.sender.id))
    safeHandle('newtab:submit', (e, payload) => this.newTabSubmit(e.sender.id, payload))
    safeHandle('newtab:open-url', (e, url) => { const rec = this.findByWc(e.sender.id); if (rec && url) rec.view.webContents.loadURL(url) })
    safeHandle('newtab:add-bookmark', (_e, payload) => this.settings.toggleBookmark(payload || {}))

    this.addTab(null)
    this.layout()
  }
  bg() { return this.settings.getTheme() === 'light' ? '#ffffff' : '#0b0d10' }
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
    if (key === 't' && input.shift) { event.preventDefault(); this.addTab(null, { isPrivate: true }); return }
    if (key === 't') { event.preventDefault(); this.addTab(null); return }
    if (key === 'w' && this.activeId) { event.preventDefault(); this.close(this.activeId); return }
    if (key === 'l') { event.preventDefault(); this.tabBar.webContents.focus(); this.tabBar.webContents.send('tabs:focus-omnibox'); return }
    if (key === 'k') { event.preventDefault(); if (this.openPalette) this.openPalette(); return }
    if (key === 'd') { event.preventDefault(); this.toggleBookmarkActive(); return }
  }
  addTab(url, { isPrivate = false, focus = true } = {}) {
    const id = crypto.randomUUID()
    const webPreferences = {
      preload: path.join(__dirname, '../preload/newtab.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true,
      ...(isPrivate ? { partition: 'private' } : {}),
    }
    const view = new WebContentsView({ webPreferences })
    view.setBackgroundColor(this.bg())
    const rec = { id, view, isPrivate }
    view.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
      if (targetUrl) this.addTab(targetUrl, { isPrivate })
      return { action: 'deny' }
    })
    view.webContents.on('before-input-event', (e, i) => this.handleShortcut(e, i))
    if (url) view.webContents.loadURL(url)
    else view.webContents.loadFile(NEWTAB_FILE)
    const recordHistory = () => {
      if (isPrivate) return
      const u = view.webContents.getURL()
      if (/^https?:\/\//i.test(u)) this.settings.addHistory({ title: view.webContents.getTitle(), url: u })
    }
    view.webContents.on('page-title-updated', () => { recordHistory(); this.emit() })
    view.webContents.on('did-navigate', () => { recordHistory(); this.emit() })
    view.webContents.on('did-navigate-in-page', () => this.emit())
    view.webContents.on('did-finish-load', () => this.emit())
    this.win.contentView.addChildView(view)
    this.tabs.set(id, rec)
    this.activate(id, focus)
    return id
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
  close(id) {
    const rec = this.tabs.get(id)
    if (!rec) return
    this.tabs.delete(id)
    this.win.contentView.removeChildView(rec.view)
    rec.view.webContents.close()
    if (this.activeId === id) {
      const next = this.tabs.keys().next()
      this.activeId = next.done ? null : next.value
    }
    if (this.tabs.size === 0) { this.addTab(null); return }
    this.layout()
    this.emit()
  }
  navigate(id, url) { const rec = this.tabs.get(id); if (rec && url) rec.view.webContents.loadURL(url) }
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
    }))
  }
  getActiveInfo() {
    const rec = this.activeId ? this.tabs.get(this.activeId) : null
    const view = rec?.view
    const url = view ? view.webContents.getURL() : ''
    const isPrivate = Boolean(rec?.isPrivate)
    const engine = this.settings.getEngineForTab(isPrivate)
    return {
      id: this.activeId, url,
      title: view ? view.webContents.getTitle() : '',
      host: hostOf(url), isPrivate,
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
      } else rec.view.setVisible(false)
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
    const bg = theme === 'light' ? '#ffffff' : '#0b0d10'
    this.tabBar.setBackgroundColor(bg)
    for (const rec of this.tabs.values()) rec.view.setBackgroundColor(bg)
    if (!this.tabBar.webContents.isDestroyed()) this.tabBar.webContents.send('theme:changed', theme)
    this.emit()
  }
  destroy() {
    for (const rec of this.tabs.values()) rec.view.webContents.close()
    this.tabs.clear()
    if (!this.tabBar.webContents.isDestroyed()) this.tabBar.webContents.close()
  }
}

module.exports = { TabManager, TAB_BAR_HEIGHT, isNewTabUrl }