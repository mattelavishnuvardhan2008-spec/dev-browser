const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('sidebar', {
  // News + sidebar shell
  fetchNews: () => ipcRenderer.invoke('news:fetch'),
  openInTab: (url) => ipcRenderer.invoke('news:open', url),
  closeSidebar: () => ipcRenderer.invoke('sidebar:set-open', false),
  onState: (cb) => ipcRenderer.on('sidebar:state', (_e, state) => cb(state)),

  // AI
  getAiConfig: () => ipcRenderer.invoke('ai:get-config'),
  saveAiConfig: (cfg) => ipcRenderer.invoke('ai:save-config', cfg),
  clearAiKey: () => ipcRenderer.invoke('ai:clear-key'),
  sendAiChat: (messages) => ipcRenderer.invoke('ai:chat', messages),
  abortAi: () => ipcRenderer.invoke('ai:abort'),
  onAiChunk: (cb) => ipcRenderer.on('ai:chunk', (_e, text) => cb(text)),
  onAiDone: (cb) => ipcRenderer.on('ai:done', (_e, info) => cb(info)),
  onAiError: (cb) => ipcRenderer.on('ai:error', (_e, msg) => cb(msg)),

  // GitHub
  getGithubConfig: () => ipcRenderer.invoke('github:get-config'),
  saveGithubConfig: (cfg) => ipcRenderer.invoke('github:save-config', cfg),
  startGithubFlow: (clientId) => ipcRenderer.invoke('github:start-flow', { clientId }),
  cancelGithubFlow: () => ipcRenderer.invoke('github:cancel-flow'),
  githubLogout: () => ipcRenderer.invoke('github:logout'),
  githubListRepos: () => ipcRenderer.invoke('github:list-repos'),
  githubPreviewFile: (payload) => ipcRenderer.invoke('github:preview-file', payload),
  githubCommitFile: (payload) => ipcRenderer.invoke('github:commit-file', payload),
  onGithubDeviceCode: (cb) => ipcRenderer.on('github:device-code', (_e, info) => cb(info)),
  onGithubAuthSuccess: (cb) => ipcRenderer.on('github:auth-success', (_e, user) => cb(user)),
  onGithubAuthError: (cb) => ipcRenderer.on('github:auth-error', (_e, msg) => cb(msg)),

  // Deployments
  getDeploymentsConfig: () => ipcRenderer.invoke('deployments:get-config'),
  saveDeploymentsConfig: (cfg) => ipcRenderer.invoke('deployments:save-config', cfg),
  listDeployments: () => ipcRenderer.invoke('deployments:list'),

  // Privacy
  getPrivacyState: () => ipcRenderer.invoke('privacy:get-state'),
  updatePrivacySettings: (partial) => ipcRenderer.invoke('privacy:update-settings', partial),
  toggleAllowlist: (host) => ipcRenderer.invoke('privacy:toggle-allowlist', host),
  clearBrowsingData: () => ipcRenderer.invoke('privacy:clear-data'),
  onPrivacyStats: (cb) => ipcRenderer.on('privacy:stats', (_e, state) => cb(state)),

  // Active tab
  getActiveTabInfo: () => ipcRenderer.invoke('tabs:get-active-info'),
  onActiveTabInfo: (cb) => ipcRenderer.on('tabs:active-info', (_e, info) => cb(info)),
})