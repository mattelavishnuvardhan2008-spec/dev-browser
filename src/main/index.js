const { app, BaseWindow, nativeTheme, Menu, session } = require('electron')
const { TabManager } = require('./tabs')
const { SidebarManager } = require('./sidebar')
const { PrivacyManager } = require('./privacy')

nativeTheme.themeSource = 'dark'

let win = null
let tabManager = null
let sidebarManager = null
let privacyManager = null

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

  sidebarManager = new SidebarManager(win, {
    privacy: privacyManager,
    onLayoutChange: () => tabManager.layout(),
    openInNewTab: (url) => tabManager.addTab(url),
    getActiveInfo: () => tabManager.getActiveInfo(),
    reloadActive: () => tabManager.reloadActive(),
  })

  tabManager.getSidebarWidth = () => sidebarManager.getWidth()
  tabManager.onActiveChange = (info) => sidebarManager.sendActiveInfo(info)
  tabManager.layout()

  win.on('resize', () => sidebarManager.layout())

  win.on('closed', () => {
    if (sidebarManager) sidebarManager.destroy()
    if (tabManager) tabManager.destroy()
    sidebarManager = null
    tabManager = null
    win = null
  })
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)

  const ses = session.defaultSession

  privacyManager = new PrivacyManager(ses, (state) => {
    if (sidebarManager) sidebarManager.send('privacy:stats', state)
  })

  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = ['fullscreen', 'clipboard-read', 'clipboard-sanitized-write']
    callback(allowed.includes(permission))
  })

  createWindow()

  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})