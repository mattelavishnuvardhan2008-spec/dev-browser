const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sidebar', {
  fetchNews: () => ipcRenderer.invoke('news:fetch'),
  openInTab: (url) => ipcRenderer.invoke('news:open', url),
  closeSidebar: () => ipcRenderer.invoke('sidebar:set-open', false),
  onState: (cb) => ipcRenderer.on('sidebar:state', (_e, s) => cb(s)),
  onOpenPanel: (cb) => ipcRenderer.on('sidebar:open-panel', (_e, p) => cb(p)),
  onThemeChanged: (cb) => ipcRenderer.on('theme:changed', (_e, t) => cb(t)),

  getSettings: () => ipcRenderer.invoke('settings:get-state'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  onSettingsChanged: (cb) => ipcRenderer.on('settings:changed', (_e, d) => cb(d)),

  getBookmarks: () => ipcRenderer.invoke('bookmarks:list'),
  addBookmark: (payload) => ipcRenderer.invoke('bookmarks:add', payload),
  removeBookmark: (id) => ipcRenderer.invoke('bookmarks:remove', id),
  toggleActiveBookmark: () => ipcRenderer.invoke('bookmarks:toggle-active'),
  getHistory: () => ipcRenderer.invoke('history:list'),
  removeHistory: (id) => ipcRenderer.invoke('history:remove', id),
  clearHistory: () => ipcRenderer.invoke('history:clear'),

  updaterGetStatus: () => ipcRenderer.invoke('updater:get-status'),
  updaterCheck: () => ipcRenderer.invoke('updater:check'),
  updaterInstall: () => ipcRenderer.invoke('updater:install'),
  onUpdaterStatus: (cb) => ipcRenderer.on('updater:status', (_e, s) => cb(s)),

  getAiConfig: () => ipcRenderer.invoke('ai:get-config'),
  saveAiConfig: (cfg) => ipcRenderer.invoke('ai:save-config', cfg),
  clearAiKey: () => ipcRenderer.invoke('ai:clear-key'),
  sendAiChat: (messages) => ipcRenderer.invoke('ai:chat', messages),
  abortAi: () => ipcRenderer.invoke('ai:abort'),
  onAiChunk: (cb) => ipcRenderer.on('ai:chunk', (_e, t) => cb(t)),
  onAiDone: (cb) => ipcRenderer.on('ai:done', (_e, i) => cb(i)),
  onAiError: (cb) => ipcRenderer.on('ai:error', (_e, m) => cb(m)),

  getGithubConfig: () => ipcRenderer.invoke('github:get-config'),
  saveGithubConfig: (cfg) => ipcRenderer.invoke('github:save-config', cfg),
  startGithubFlow: (clientId) => ipcRenderer.invoke('github:start-flow', { clientId }),
  cancelGithubFlow: () => ipcRenderer.invoke('github:cancel-flow'),
  githubLogout: () => ipcRenderer.invoke('github:logout'),
  githubListRepos: () => ipcRenderer.invoke('github:list-repos'),
  githubPreviewFile: (payload) => ipcRenderer.invoke('github:preview-file', payload),
  githubCommitFile: (payload) => ipcRenderer.invoke('github:commit-file', payload),
  onGithubDeviceCode: (cb) => ipcRenderer.on('github:device-code', (_e, i) => cb(i)),
  onGithubAuthSuccess: (cb) => ipcRenderer.on('github:auth-success', (_e, u) => cb(u)),
  onGithubAuthError: (cb) => ipcRenderer.on('github:auth-error', (_e, m) => cb(m)),

  getDeploymentsConfig: () => ipcRenderer.invoke('deployments:get-config'),
  saveDeploymentsConfig: (cfg) => ipcRenderer.invoke('deployments:save-config', cfg),
  listDeployments: () => ipcRenderer.invoke('deployments:list'),

  getPrivacyState: () => ipcRenderer.invoke('privacy:get-state'),
  updatePrivacySettings: (partial) => ipcRenderer.invoke('privacy:update-settings', partial),
  toggleAllowlist: (host) => ipcRenderer.invoke('privacy:toggle-allowlist', host),
  clearBrowsingData: () => ipcRenderer.invoke('privacy:clear-data'),
  refreshFilters: () => ipcRenderer.invoke('privacy:refresh-filters'),
  getFilterStatus: () => ipcRenderer.invoke('privacy:get-filter-status'),
  onPrivacyStats: (cb) => ipcRenderer.on('privacy:stats', (_e, s) => cb(s)),

  getActiveTabInfo: () => ipcRenderer.invoke('tabs:get-active-info'),
  onActiveTabInfo: (cb) => ipcRenderer.on('tabs:active-info', (_e, i) => cb(i)),
})