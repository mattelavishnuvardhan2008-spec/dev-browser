const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const crypto = require('node:crypto')

const TAB_BAR_HEIGHT = 44

class TabManager {
  constructor(win) {
    this.win = win
    this.tabs = new Map()
    this.activeId = null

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

    // v1: single-window. Move these handlers out when you add multi-window.
    ipcMain.handle('tabs:create', (_e, url) => this.addTab(url || 'https://example.com'))
    ipcMain.handle('tabs:activate', (_e, id) => this.activate(id))
    ipcMain.handle('tabs:close', (_e, id) => this.close(id))
    ipcMain.handle('tabs:navigate', (_e, id, url) => this.navigate(id, url))

    this.addTab('https://example.com')
    this.layout()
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
    if (this.tabs.size === 0) this.addTab('https://example.com')

    this.layout()
    this.emit()
  }

  navigate(id, url) {
    const view = this.tabs.get(id)
    if (view) view.webContents.loadURL(url)
  }

  layout() {
    if (this.win.isDestroyed()) return
    const { width, height } = this.win.getContentBounds()
    this.tabBar.setBounds({ x: 0, y: 0, width, height: TAB_BAR_HEIGHT })

    for (const [id, view] of this.tabs) {
      if (id === this.activeId) {
        view.setBounds({
          x: 0,
          y: TAB_BAR_HEIGHT,
          width,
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
    this.tabBar.webContents.send('tabs:updated', {
      activeId: this.activeId,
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