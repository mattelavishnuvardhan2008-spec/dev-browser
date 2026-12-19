const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tabbar', {
  createTab: (url) => ipcRenderer.invoke('tabs:create', url),
  activateTab: (id) => ipcRenderer.invoke('tabs:activate', id),
  closeTab: (id) => ipcRenderer.invoke('tabs:close', id),
  navigate: (id, url) => ipcRenderer.invoke('tabs:navigate', id, url),
  goBack: (id) => ipcRenderer.invoke('tabs:back', id),
  goForward: (id) => ipcRenderer.invoke('tabs:forward', id),
  reload: (id) => ipcRenderer.invoke('tabs:reload', id),
  toggleSidebar: () => ipcRenderer.invoke('sidebar:toggle'),
  onUpdated: (cb) => ipcRenderer.on('tabs:updated', (_e, state) => cb(state)),
  onFocusOmnibox: (cb) => ipcRenderer.on('tabs:focus-omnibox', () => cb()),
})