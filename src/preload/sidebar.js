const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sidebar', {
  fetchNews: () => ipcRenderer.invoke('news:fetch'),
  openInTab: (url) => ipcRenderer.invoke('news:open', url),
  closeSidebar: () => ipcRenderer.invoke('sidebar:set-open', false),
  onState: (cb) => ipcRenderer.on('sidebar:state', (_e, state) => cb(state)),
})