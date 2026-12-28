const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tabbar', {
  createTab: (url) => ipcRenderer.invoke('tabs:create', url),
  createPrivateTab: () => ipcRenderer.invoke('tabs:create-private'),
  reopenTab: () => ipcRenderer.invoke('tabs:reopen'),
  activateTab: (id) => ipcRenderer.invoke('tabs:activate', id),
  closeTab: (id) => ipcRenderer.invoke('tabs:close', id),
  duplicateTab: (id) => ipcRenderer.invoke('tabs:duplicate', id),
  toggleMute: (id) => ipcRenderer.invoke('tabs:toggle-mute', id),
  navigateInput: (id, value) => ipcRenderer.invoke('tabs:navigate-input', id, value),
  goBack: (id) => ipcRenderer.invoke('tabs:back', id),
  goForward: (id) => ipcRenderer.invoke('tabs:forward', id),
  reload: (id) => ipcRenderer.invoke('tabs:reload', id),
  zoom: (id, dir) => ipcRenderer.invoke('tabs:zoom', id, dir),
  findStart: (text, forward) => ipcRenderer.invoke('tabs:find-start', text, forward),
  findStop: () => ipcRenderer.invoke('tabs:find-stop'),
  toggleBookmark: () => ipcRenderer.invoke('tabs:toggle-bookmark'),
  toggleSidebar: () => ipcRenderer.invoke('sidebar:toggle'),
  openPalette: () => ipcRenderer.invoke('palette:open'),

  winMinimize: () => ipcRenderer.invoke('win:minimize'),
  winMaximize: () => ipcRenderer.invoke('win:maximize'),
  winClose: () => ipcRenderer.invoke('win:close'),

  onUpdated: (cb) => ipcRenderer.on('tabs:updated', (_e, state) => cb(state)),
  onFocusOmnibox: (cb) => ipcRenderer.on('tabs:focus-omnibox', () => cb()),
  onOpenFind: (cb) => ipcRenderer.on('tabs:open-find', () => cb()),
  onFindResult: (cb) => ipcRenderer.on('tabs:find-result', (_e, res) => cb(res)),
  onThemeChanged: (cb) => ipcRenderer.on('theme:changed', (_e, theme) => cb(theme)),
  onWinMaximized: (cb) => ipcRenderer.on('win:maximized', (_e, info) => cb(info)),
})