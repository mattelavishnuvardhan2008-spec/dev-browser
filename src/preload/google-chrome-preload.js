const { contextBridge } = require('electron')

try {
  contextBridge.executeInMainWorld({
    func: () => {
      try {
        Object.defineProperty(navigator, 'webdriver', { get: () => false })
      } catch {}

      if (!window.chrome) window.chrome = {}

      if (!window.chrome.loadTimes) {
        window.chrome.loadTimes = () => ({
          requestTime: 0, startLoadTime: 0, commitLoadTime: 0,
          finishDocumentLoadTime: 0, finishLoadTime: 0, firstPaintTime: 0,
          firstPaintAfterLoadTime: 0, navigationType: 'other',
          wasFetchedViaSpdy: false, wasNpnNegotiated: false,
          npnNegotiatedProtocol: 'unknown', wasAlternateProtocolAvailable: false,
          connectionInfo: 'http/1.1',
        })
      }

      if (!window.chrome.csi) {
        window.chrome.csi = () => ({ startE: 0, onloadT: 0, pageT: 0, tran: 15 })
      }

      if (!window.chrome.app) {
        window.chrome.app = {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
          getDetails: () => null,
          getIsInstalled: () => false,
          runningState: () => 'cannot_run',
        }
      }

      if (!window.chrome.runtime) {
        window.chrome.runtime = {
          connect: () => ({ onMessage: { addListener: () => {} }, postMessage: () => {}, disconnect: () => {} }),
          sendMessage: () => {},
          id: undefined,
        }
      }
    },
  })
} catch (err) {
  console.warn('google-chrome-preload failed:', err)
}