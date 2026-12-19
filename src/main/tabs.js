const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const crypto = require('node:crypto')

const TAB_BAR_HEIGHT = 44

class TabManager {
  constructor(win) {
    this.win = win
    this.tabs = new Map()
    this.activeId = null
    this.getSidebarWidth = () => 0

    this.tabBar = new WebContentsView({
      webPreferences: {
        preload: path.join(__dirname, '../preload/tabbar.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    this.tabBar.setBackgroundColor('#0b0d10')
    win.contentView.addChildView(this.tabBar)
    this.tabBar.webContents.loadFile(path.join(__dirname, '../renderer/tabbar.html'))

    win.on('resize', () => this.layout())

    ipcMain.handle('tabs:create', (_e, url) => this.addTab(url || 'https://example.com'))
    ipcMain.handle('tabs:activate', (_e, id) => this.activate(id))
    ipcMain.handle('tabs:close', (_e, id) => this.close(id))
    ipcMain.handle('tabs:navigate', (_e, id, url) => this.navigate(id, url))
    ipcMain.handle('tabs:back', (_e, id) => this.back(id))
    ipcMain.handle('tabs:forward', (_e, id) => this.forward(id))
    ipcMain.handle('tabs:reload', (_e, id) => this.reload(id))
    ipcMain.handle('sidebar:toggle-from-tabbar', () => {
      // handled by SidebarManager via same IPC channel below if needed
    })

    this.tabBar.webContents.on('before-input-event', (event, input) => {
      this.handleShortcut(event, input)
    })

    this.addTab('https://example.com')
    this.layout()
  }

  handleShortcut(event, input) {
    if (input.type !== 'keyDown') return
    const mod = input.control || input.meta
    if (!mod) return

    const key = input.key.toLowerCase()

    if (key === 't') {
      event.preventDefault()
      this.addTab('https://example.com')
    } else if (key === 'w' && this.activeId) {
      event.preventDefault()
      this.close(this.activeId)
    } else if (key === 'l') {
      event.preventDefault()
      this.tabBar.webContents.focus()
      this.tabBar.webContents.send('tabs:focus-omnibox')
    }
  }

  addTab(url) {
    const id = crypto.randomUUID()
    const view = new WebContentsView({
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    })
    view.setBackgroundColor('#0b0d10')

    view.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
      if (targetUrl) this.addTab(targetUrl)
      return { action: 'deny' }
    })

    view.webContents.on('before-input-event', (event, input) => {
      this.handleShortcut(event, input)
    })

    view.webContents.loadURL(url)

    view.webContents.on('page-title-updated', () => this.emit())
    view.webContents.on('did-navigate', () => this.emit())
    view.webContents.on('did-navigate-in-page', () => this.emit())

    this.win.contentView.addChildView(view)
    this.tabs.set(id, view)
    this.activate(id)
    return id
  }

  activate(id) {
    if (!this.tabs.has(id)) return
    this.activeId = id
    this.layout()
    this.emit()
    const view = this.tabs.get(id)
    if (view) view.webContents.focus()
  }

  close(id) {
    const view = this.tabs.get(id)
    if (!view) return

    this.tabs.delete(id)
    this.win.contentView.removeChildView(view)
    view.webContents.close()

    if (this.activeId === id) {
      const next = this.tabs.keys().next()
      this.activeId = next.done ? null : next.value
    }
    if (this.tabs.size === 0) {
      this.addTab('https://example.com')
      return
    }

    this.layout()
    this.emit()
  }

  navigate(id, url) {
    const view = this.tabs.get(id)
    if (view) view.webContents.loadURL(url)
  }

  back(id) {
    const view = this.tabs.get(id)
    if (view && view.webContents.navigationHistory.canGoBack()) {
      view.webContents.navigationHistory.goBack()
    }
  }

  forward(id) {
    const view = this.tabs.get(id)
    if (view && view.webContents.navigationHistory.canGoForward()) {
      view.webContents.navigationHistory.goForward()
    }
  }

  reload(id) {
    const view = this.tabs.get(id)
    if (view) view.webContents.reload()
  }

  layout() {
    if (this.win.isDestroyed()) return
    const { width, height } = this.win.getContentBounds()
    const sidebarWidth = this.getSidebarWidth()
    const tabContentWidth = Math.max(0, width - sidebarWidth)

    this.tabBar.setBounds({ x: 0, y: 0, width, height: TAB_BAR_HEIGHT })

    for (const [id, view] of this.tabs) {
      if (id === this.activeId) {
        view.setBounds({
          x: 0,
          y: TAB_BAR_HEIGHT,
          width: tabContentWidth,
          height: height - TAB_BAR_HEIGHT,
        })
        view.setVisible(true)
      } else {
        view.setVisible(false)
      }
    }
  }

  emit() {
    if (this.tabBar.webContents.isDestroyed()) return
    const activeView = this.activeId ? this.tabs.get(this.activeId) : null
    this.tabBar.webContents.send('tabs:updated', {
      activeId: this.activeId,
      canGoBack: activeView ? activeView.webContents.navigationHistory.canGoBack() : false,
      canGoForward: activeView ? activeView.webContents.navigationHistory.canGoForward() : false,
      tabs: [...this.tabs.entries()].map(([id, view]) => ({
        id,
        title: view.webContents.getTitle() || 'New Tab',
        url: view.webContents.getURL(),
      })),
    })
  }

  destroy() {
    for (const view of this.tabs.values()) view.webContents.close()
    this.tabs.clear()
    if (!this.tabBar.webContents.isDestroyed()) this.tabBar.webContents.close()
  }
}

module.exports = { TabManager }