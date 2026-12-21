const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('palette', {
  getState: () => ipcRenderer.invoke('palette:get-state'),
  run: (payload) => ipcRenderer.invoke('palette:run', payload),
  close: () => ipcRenderer.invoke('palette:close'),
  onOpened: (cb) => ipcRenderer.on('palette:opened', (_e, s) => cb(s)),
  onState: (cb) => ipcRenderer.on('palette:state', (_e, s) => cb(s)),
  onThemeChanged: (cb) => ipcRenderer.on('theme:changed', (_e, t) => cb(t)),
})