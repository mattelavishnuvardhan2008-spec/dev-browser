const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('tabbar', {
  createTab: (url) => ipcRenderer.invoke('tabs:create', url),
  createPrivateTab: () => ipcRenderer.invoke('tabs:create-private'),
  activateTab: (id) => ipcRenderer.invoke('tabs:activate', id),
  closeTab: (id) => ipcRenderer.invoke('tabs:close', id),
  navigateInput: (id, value) => ipcRenderer.invoke('tabs:navigate-input', id, value),
  goBack: (id) => ipcRenderer.invoke('tabs:back', id),
  goForward: (id) => ipcRenderer.invoke('tabs:forward', id),
  reload: (id) => ipcRenderer.invoke('tabs:reload', id),
  toggleBookmark: () => ipcRenderer.invoke('tabs:toggle-bookmark'),
  toggleSidebar: () => ipcRenderer.invoke('sidebar:toggle'),
  openPalette: () => ipcRenderer.invoke('palette:open'),
  onUpdated: (cb) => ipcRenderer.on('tabs:updated', (_e, state) => cb(state)),
  onFocusOmnibox: (cb) => ipcRenderer.on('tabs:focus-omnibox', () => cb()),
  onThemeChanged: (cb) => ipcRenderer.on('theme:changed', (_e, theme) => cb(theme)),
})