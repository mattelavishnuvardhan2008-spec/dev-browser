const { app, BaseWindow, nativeTheme } = require('electron')
const path = require('node:path')
const os = require('node:os')

app.setPath('userData', path.join(os.tmpdir(), 'dev-browser'))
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
    ...(isMac
      ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } }
      : {}),
  })

  tabManager = new TabManager(win)

  win.on('closed', () => {
    if (tabManager) tabManager.destroy()
    tabManager = null
    win = null
  })
}

app.whenReady().then(() => {
  createWindow()
  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})