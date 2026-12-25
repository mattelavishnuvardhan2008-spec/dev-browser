const { app, BaseWindow, nativeTheme, Menu, session } = require('electron')
const path = require('node:path')
const { SettingsManager } = require('./services/settings')
const { TabManager } = require('./tabs')
const { SidebarManager } = require('./sidebar')
const { PaletteManager } = require('./palette')
const { PrivacyManager } = require('./privacy')
const updaterManager = require('./updater')

function cleanUserAgent() {
  if (app.userAgentFallback) {
    app.userAgentFallback = app.userAgentFallback
      .replace(/\s?Electron\/\S+/gi, '')
      .replace(/\s?dev-browser\/\S+/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
  }
}

cleanUserAgent()

let win = null
let tabManager = null
let sidebarManager = null
let paletteManager = null
let privacyManager = null
let settingsManager = null
let lastTheme = 'dark'

function setPermissionHandler(ses) {
  ses.setPermissionRequestHandler((_wc, permission, callback) => {
    callback(['fullscreen', 'clipboard-read', 'clipboard-sanitized-write'].includes(permission))
  })
}

function applyTheme(theme) {
  const isLight = theme === 'light'
  nativeTheme.themeSource = isLight ? 'light' : 'dark'
  const bg = isLight ? '#ffffff' : '#0b0d10'
  if (win && !win.isDestroyed() && typeof win.setBackgroundColor === 'function') {
    win.setBackgroundColor(bg)
  }
  if (tabManager) tabManager.setTheme(theme)
  if (sidebarManager) sidebarManager.setTheme(theme)
  if (paletteManager) paletteManager.setTheme(theme)
}

function createWindow() {
  const isMac = process.platform === 'darwin'
  lastTheme = settingsManager.getTheme()
  const bg = lastTheme === 'light' ? '#ffffff' : '#0b0d10'

  win = new BaseWindow({
    width: 1280,
    height: 820,
    backgroundColor: bg,
    autoHideMenuBar: true,
    ...(isMac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 14 } } : {}),
  })
  if (typeof win.setMenuBarVisibility === 'function') win.setMenuBarVisibility(false)

  tabManager = new TabManager(win, {
    settings: settingsManager,
    privacy: privacyManager,
    openPalette: () => paletteManager && paletteManager.open(),
    onActiveChange: (info) => {
      if (sidebarManager) sidebarManager.sendActiveInfo(info)
    },
  })

  sidebarManager = new SidebarManager(win, {
    settings: settingsManager,
    privacy: privacyManager,
    updater: updaterManager,
    onLayoutChange: () => {
      if (tabManager) tabManager.layout()
      if (paletteManager) paletteManager.layout()
    },
    openInNewTab: (url, opts) => tabManager.addTab(url, opts),
    getActiveInfo: () => tabManager.getActiveInfo(),
    reloadActive: () => tabManager.reloadActive(),
  })

  paletteManager = new PaletteManager(win, {
    settings: settingsManager,
    callbacks: {
      getTabs: () => tabManager.getTabsState(),
      getActiveInfo: () => tabManager.getActiveInfo(),
      createTab: (url) => tabManager.addTab(url),
      createPrivateTab: () => tabManager.addTab(null, { isPrivate: true }),
      switchTab: (id) => tabManager.activate(id),
      navigateTab: (id, url) => tabManager.navigate(id, url),
      openPanel: (panel) => sidebarManager.openPanel(panel),
      toggleSidebar: () => sidebarManager.toggle(),
      focusActiveTab: () => tabManager.focusActive(),
    },
  })

  tabManager.getSidebarWidth = () => sidebarManager.getWidth()
  tabManager.layout()
  sidebarManager.layout()
  paletteManager.layout()
  sidebarManager.sendActiveInfo(tabManager.getActiveInfo())

  settingsManager.onChange = (state, reason) => {
    if (state.theme !== lastTheme) {
      lastTheme = state.theme
      applyTheme(state.theme)
    }
    if (sidebarManager) sidebarManager.send('settings:changed', { state, reason })
    if (tabManager) tabManager.onSettingsChanged(reason)
    if (paletteManager) paletteManager.broadcastState()
  }

  win.on('resize', () => {
    if (tabManager) tabManager.layout()
    if (sidebarManager) sidebarManager.layout()
    if (paletteManager) paletteManager.layout()
  })

  win.on('closed', () => {
    settingsManager.onChange = null
    if (paletteManager) paletteManager.destroy()
    if (sidebarManager) sidebarManager.destroy()
    if (tabManager) tabManager.destroy()
    paletteManager = null
    sidebarManager = null
    tabManager = null
    win = null
  })
}

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  cleanUserAgent()

  settingsManager = new SettingsManager()
  lastTheme = settingsManager.getTheme()
  nativeTheme.themeSource = lastTheme === 'light' ? 'light' : 'dark'

  const defSes = session.defaultSession
  const privSes = session.fromPartition('private')

  const chromePreload = path.join(__dirname, '../preload/google-chrome-preload.js')
  defSes.setPreloads([chromePreload])
  privSes.setPreloads([chromePreload])

  privacyManager = new PrivacyManager(defSes, (state) => {
    if (sidebarManager) sidebarManager.send('privacy:stats', state)
  })
  privacyManager.attachSession(privSes)
  setPermissionHandler(defSes)
  setPermissionHandler(privSes)

  updaterManager.init((status) => {
    if (sidebarManager) sidebarManager.send('updater:status', status)
  })

  createWindow()

  setTimeout(() => {
    if (settingsManager.getState().autoUpdate && app.isPackaged) updaterManager.check(false)
  }, 5000)

  app.on('activate', () => {
    if (BaseWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  if (privacyManager) privacyManager.destroy()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})