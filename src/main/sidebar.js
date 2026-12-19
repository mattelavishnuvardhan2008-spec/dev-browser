const { WebContentsView, ipcMain } = require('electron')
const path = require('node:path')
const { getDevNews } = require('./services/news')

const SIDEBAR_WIDTH = 340

class SidebarManager {
  constructor(win, { onLayoutChange, openInNewTab }) {
    this.win = win
    this.onLayoutChange = onLayoutChange
    this.openInNewTab = openInNewTab
    this.isOpen = true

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

    ipcMain.handle('sidebar:toggle', () => this.toggle())
    ipcMain.handle('sidebar:set-open', (_e, open) => this.setOpen(open))
    ipcMain.handle('news:fetch', () => getDevNews())
    ipcMain.handle('news:open', (_e, url) => {
      if (url && this.openInNewTab) this.openInNewTab(url)
    })

    this.layout()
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
    if (!this.view.webContents.isDestroyed()) {
      this.view.webContents.send('sidebar:state', { open: this.isOpen })
    }
  }

  layout() {
    if (this.win.isDestroyed()) return
    const { width, height } = this.win.getContentBounds()
    const top = 44 // TAB_BAR_HEIGHT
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
    if (!this.view.webContents.isDestroyed()) {
      this.view.webContents.close()
    }
  }
}

module.exports = { SidebarManager, SIDEBAR_WIDTH }