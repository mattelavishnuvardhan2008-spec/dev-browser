const { app, BaseWindow, nativeTheme, Menu } = require('electron')
const { TabManager } = require('./tabs')

nativeTheme.themeSource = 'dark'

let win = null
let tabManager = null

function createWindow() {
  const isMac = process.platform === 'darwin'

  win = new BaseWindow({
    width: 1280,
    height: 820,
    backgroundColor: '#0b0d10',
    autoHideMenuBar: true,
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } }
      : {}),
  })

  if (typeof win.setMenuBarVisibility === 'function') {
    win.setMenuBarVisibility(false)
  }

  tabManager = new TabManager(win)

  win.on('closed', () => {
    if (tabManager) tabManager.destroy()
    tabManager = null
    win = null
  })
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  createWindow()
  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})