const { app, ipcMain } = require('electron')
let autoUpdater = null
try { autoUpdater = require('electron-updater').autoUpdater } catch {}

let status = { state: 'idle', message: 'Up to date', version: app.getVersion(), progress: 0 }
let notify = null
function safeHandle(ch, fn) { ipcMain.removeHandler(ch); ipcMain.handle(ch, fn) }
function setStatus(partial) {
  status = { ...status, ...partial, version: app.getVersion() }
  if (notify) notify(status)
  return status
}
function init(onStatus) {
  notify = onStatus
  setStatus({})
  if (!autoUpdater) { setStatus({ state: 'error', message: 'electron-updater not installed' }); return }
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.on('checking-for-update', () => setStatus({ state: 'checking', message: 'Checking for updates…' }))
  autoUpdater.on('update-available', (info) => setStatus({ state: 'available', message: `Update ${info.version} available. Downloading…` }))
  autoUpdater.on('update-not-available', () => setStatus({ state: 'not-available', message: 'You are on the latest version.' }))
  autoUpdater.on('download-progress', (p) => setStatus({ state: 'downloading', message: `Downloading update… ${Math.round(p.percent)}%`, progress: p.percent }))
  autoUpdater.on('update-downloaded', (info) => setStatus({ state: 'downloaded', message: `Update ${info.version} ready. Restart to install.` }))
  autoUpdater.on('error', (err) => setStatus({ state: 'error', message: String(err?.message || err) }))
  safeHandle('updater:get-status', () => status)
  safeHandle('updater:check', () => check(true))
  safeHandle('updater:install', () => quitAndInstall())
}
async function check(manual = false) {
  if (!app.isPackaged) {
    return setStatus({ state: 'dev', message: `Auto-update works after packaging. Dev version ${app.getVersion()}` })
  }
  if (!autoUpdater) return status
  try {
    setStatus({ state: 'checking', message: 'Checking for updates…' })
    await autoUpdater.checkForUpdates()
    return status
  } catch (err) {
    return setStatus({ state: 'error', message: String(err?.message || err) })
  }
}
function quitAndInstall() {
  if (autoUpdater && app.isPackaged && status.state === 'downloaded') autoUpdater.quitAndInstall()
}
module.exports = { init, check, quitAndInstall, getStatus: () => status }