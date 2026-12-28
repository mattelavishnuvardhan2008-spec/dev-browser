const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')

function safeHandle(ch, fn) {
  ipcMain.removeHandler(ch)
  ipcMain.handle(ch, fn)
}

class PaletteManager {
  constructor(win, { settings, callbacks }) {
    this.win = win
    this.settings = settings
    this.callbacks = callbacks
    this.isOpen = false
    this.suppressBlur = false

    this.view = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '../preload/palette.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    this.view.setBackgroundColor(this.bg())
    win.contentView.addChildView(this.view)
    this.view.webContents.loadFile(path.join(__dirname, '../renderer/palette.html'))
    this.view.setVisible(false)
    this.view.webContents.on('blur', () => { if (this.isOpen && !this.suppressBlur) this.hide(false) })

    safeHandle('palette:get-state', () => this.getState())
    safeHandle('palette:run', (_e, payload) => this.run(payload || {}))
    safeHandle('palette:close', () => this.hide(true))
    safeHandle('palette:open', () => { this.open(); return { ok: true } })
    this.layout()
  }

  bg() { return this.settings.getTheme() === 'light' ? '#ffffff' : '#0a0a0a' }

  getState() {
    const info = this.callbacks.getActiveInfo ? this.callbacks.getActiveInfo() : {}
    const s = this.settings.getState()
    return {
      theme: s.theme,
      version: s.version,
      engines: s.searchEngines,
      tabs: this.callbacks.getTabs ? this.callbacks.getTabs() : [],
      activeId: info.id || null,
      activeIsPrivate: Boolean(info.isPrivate),
      panels: ['news', 'ai', 'git', 'deploy', 'privacy', 'marks', 'settings'],
    }
  }

  open() {
    this.isOpen = true
    this.suppressBlur = true
    this.layout()
    this.view.setVisible(true)
    this.view.webContents.focus()
    this.view.webContents.send('palette:opened', this.getState())
    setTimeout(() => { this.suppressBlur = false }, 250)
  }

  hide(refocus = true) {
    if (!this.isOpen) return
    this.isOpen = false
    this.view.setVisible(false)
    if (refocus && this.callbacks.focusActiveTab) this.callbacks.focusActiveTab()
  }

  toggle() { this.isOpen ? this.hide(true) : this.open() }

  layout() {
    if (this.win.isDestroyed()) return
    const { width, height } = this.win.getContentBounds()
    const w = Math.min(640, Math.max(320, width - 48))
    const h = Math.min(420, Math.max(240, height - 120))
    this.view.setBounds({ x: Math.round((width - w) / 2), y: 64, width: w, height: h })
  }

  setTheme(theme) {
    this.view.setBackgroundColor(theme === 'light' ? '#ffffff' : '#0a0a0a')
    if (!this.view.webContents.isDestroyed()) this.view.webContents.send('theme:changed', theme)
  }

  broadcastState() {
    if (!this.view.webContents.isDestroyed()) this.view.webContents.send('palette:state', this.getState())
  }

  async run({ action, payload } = {}) {
    if (action === 'new-tab') { this.callbacks.createTab(null); this.hide(true); return { ok: true } }
    if (action === 'new-private-tab') { this.callbacks.createPrivateTab(); this.hide(true); return { ok: true } }
    if (action === 'switch-tab') { this.callbacks.switchTab(payload?.id); this.hide(true); return { ok: true } }
    if (action === 'open-panel') { this.callbacks.openPanel(payload?.panel); this.hide(true); return { ok: true } }
    if (action === 'toggle-sidebar') { this.callbacks.toggleSidebar(); this.hide(true); return { ok: true } }
    if (action === 'submit') {
      const info = this.callbacks.getActiveInfo ? this.callbacks.getActiveInfo() : {}
      const target = this.settings.resolveInput(payload?.input, { isPrivate: Boolean(info.isPrivate) })
      if (target) {
        if (info.id) this.callbacks.navigateTab(info.id, target)
        else this.callbacks.createTab(target)
      }
      this.hide(true)
      return { ok: true, target }
    }
    return { ok: false }
  }

  destroy() {
    if (!this.view.webContents.isDestroyed()) this.view.webContents.close()
  }
}

module.exports = { PaletteManager }