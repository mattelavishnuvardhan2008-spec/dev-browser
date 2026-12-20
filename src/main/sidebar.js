const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const { getDevNews } = require('./services/news')
const ai = require('./services/ai')
const github = require('./services/github')
const deployments = require('./services/deployments')

const SIDEBAR_WIDTH = 340

function safeHandle(channel, handler) {
  ipcMain.removeHandler(channel)
  ipcMain.handle(channel, handler)
}

class SidebarManager {
  constructor(win, { privacy, onLayoutChange, openInNewTab, getActiveInfo, reloadActive }) {
    this.win = win
    this.privacy = privacy
    this.onLayoutChange = onLayoutChange
    this.openInNewTab = openInNewTab
    this.getActiveInfo = getActiveInfo
    this.reloadActive = reloadActive
    this.isOpen = true
    this.lastActiveInfo = { url: '', host: '' }

    this.view = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '../preload/sidebar.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    this.view.setBackgroundColor('#0f1216')
    win.contentView.addChildView(this.view)
    this.view.webContents.loadFile(path.join(__dirname, '../renderer/sidebar.html'))

    this.registerIpc()
    this.layout()
  }

  send(channel, payload) {
    if (!this.view.webContents.isDestroyed()) {
      this.view.webContents.send(channel, payload)
    }
  }

  sendActiveInfo(info) {
    this.lastActiveInfo = info || { url: '', host: '' }
    this.send('tabs:active-info', {
      ...this.lastActiveInfo,
      allowlisted: this.privacy ? this.privacy.isAllowlisted(this.lastActiveInfo.host) : false,
    })
  }

  registerIpc() {
    safeHandle('sidebar:toggle', () => this.toggle())
    safeHandle('sidebar:set-open', (_e, open) => this.setOpen(open))

    safeHandle('news:fetch', () => getDevNews())
    safeHandle('news:open', (_e, url) => {
      if (url && this.openInNewTab) this.openInNewTab(url)
    })

    // AI
    safeHandle('ai:get-config', () => ai.getPublicConfig())
    safeHandle('ai:save-config', (_e, cfg) => ai.saveConfig(cfg || {}))
    safeHandle('ai:clear-key', () => ai.clearKey())
    safeHandle('ai:abort', () => ai.abortChat())
    safeHandle('ai:chat', (_e, messages) => {
      ai.streamChat({
        messages: Array.isArray(messages) ? messages : [],
        onChunk: (chunk) => this.send('ai:chunk', chunk),
        onDone: (aborted) => this.send('ai:done', { aborted: Boolean(aborted) }),
        onError: (message) => this.send('ai:error', message),
      })
      return { started: true }
    })

    // GitHub
    safeHandle('github:get-config', async () => ({
      ...github.getPublicConfig(),
      user: await github.getUser(),
    }))
    safeHandle('github:save-config', (_e, cfg) => github.saveConfig(cfg || {}))
    safeHandle('github:start-flow', (_e, { clientId }) => {
      github.startDeviceFlow({
        clientId,
        onDeviceCode: (info) => {
          this.send('github:device-code', info)
          if (info.verification_uri && this.openInNewTab) {
            this.openInNewTab(info.verification_uri)
          }
        },
        onSuccess: (user) => this.send('github:auth-success', user),
        onError: (message) => this.send('github:auth-error', message),
      })
      return { started: true }
    })
    safeHandle('github:cancel-flow', () => github.cancelDeviceFlow())
    safeHandle('github:logout', () => github.logout())
    safeHandle('github:list-repos', () => github.listRepos())
    safeHandle('github:preview-file', (_e, payload) => github.previewFile(payload || {}))
    safeHandle('github:commit-file', (_e, payload) => github.commitFile(payload || {}))

    // Deployments
    safeHandle('deployments:get-config', () => deployments.getPublicConfig())
    safeHandle('deployments:save-config', (_e, cfg) => deployments.saveConfig(cfg || {}))
    safeHandle('deployments:clear-tokens', () => deployments.clearTokens())
    safeHandle('deployments:list', () => deployments.listDeployments())

    // Privacy
    safeHandle('privacy:get-state', () => this.privacy ? this.privacy.getState() : {})
    safeHandle('privacy:update-settings', (_e, partial) => {
      const state = this.privacy.updateSettings(partial || {})
      if (typeof partial?.adblockEnabled === 'boolean' && this.reloadActive) this.reloadActive()
      return state
    })
    safeHandle('privacy:toggle-allowlist', (_e, host) => {
      const targetHost = host || this.lastActiveInfo.host
      const state = this.privacy.toggleAllowlist(targetHost)
      if (this.reloadActive) this.reloadActive()
      this.sendActiveInfo(this.lastActiveInfo)
      return state
    })
    safeHandle('privacy:clear-data', async () => {
      await this.privacy.clearBrowsingData()
      return { ok: true }
    })

    // Active tab info
    safeHandle('tabs:get-active-info', () => {
      const info = this.getActiveInfo ? this.getActiveInfo() : { url: '', host: '' }
      return {
        ...info,
        allowlisted: this.privacy ? this.privacy.isAllowlisted(info.host) : false,
      }
    })
  }

  getWidth() {
    return this.isOpen ? SIDEBAR_WIDTH : 0
  }

  toggle() {
    this.setOpen(!this.isOpen)
  }

  setOpen(open) {
    this.isOpen = Boolean(open)
    this.layout()
    if (this.onLayoutChange) this.onLayoutChange()
    this.send('sidebar:state', { open: this.isOpen })
  }

  layout() {
    if (this.win.isDestroyed()) return
    const { width, height } = this.win.getContentBounds()
    const top = 44
    const w = this.getWidth()

    this.view.setBounds({
      x: width - w,
      y: top,
      width: w,
      height: height - top,
    })
    this.view.setVisible(this.isOpen)
  }

  destroy() {
    ai.abortChat()
    github.cancelDeviceFlow()
    if (!this.view.webContents.isDestroyed()) this.view.webContents.close()
  }
}

module.exports = { SidebarManager, SIDEBAR_WIDTH }