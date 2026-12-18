const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('tabbar', {
  createTab: (url) => ipcRenderer.invoke('tabs:create', url),
  activateTab: (id) => ipcRenderer.invoke('tabs:activate', id),
  closeTab: (id) => ipcRenderer.invoke('tabs:close', id),
  navigate: (id, url) => ipcRenderer.invoke('tabs:navigate', id, url),
  onUpdated: (cb) => ipcRenderer.on('tabs:updated', (_e, state) => cb(state)),
})