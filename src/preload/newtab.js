const { contextBridge, ipcRenderer } = require('electron')
const isLocalNewTab =
  typeof location !== 'undefined' &&
  location.protocol === 'file:' &&
  location.pathname.toLowerCase().includes('newtab.html')
if (isLocalNewTab) {
  contextBridge.exposeInMainWorld('newtab', {
    getState: () => ipcRenderer.invoke('newtab:get-state'),
    submit: (payload) => ipcRenderer.invoke('newtab:submit', payload),
    openUrl: (url) => ipcRenderer.invoke('newtab:open-url', url),
    toggleBookmark: (payload) => ipcRenderer.invoke('newtab:add-bookmark', payload),
    onState: (cb) => ipcRenderer.on('newtab:state-changed', (_e, s) => cb(s)),
  })
}