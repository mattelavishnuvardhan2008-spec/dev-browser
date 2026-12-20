const panelTabs = document.querySelectorAll('.panel-tab')
const panels = document.querySelectorAll('.panel')
const closeBtn = document.getElementById('close-sidebar')

function switchPanel(name) {
  panelTabs.forEach((btn) => btn.classList.toggle('active', btn.dataset.panel === name))
  panels.forEach((p) => p.classList.toggle('active', p.id === `panel-${name}`))
  if (name === 'privacy') refreshPrivacyUI()
  if (name === 'deploy') loadDeployments()
  if (name === 'git') loadGithubConfig()
}
panelTabs.forEach((btn) => btn.addEventListener('click', () => switchPanel(btn.dataset.panel)))
closeBtn.addEventListener('click', () => window.sidebar.closeSidebar())

/* ---------------- Dev News ---------------- */
const newsList = document.getElementById('news-list')
const newsStatus = document.getElementById('news-status')
const refreshBtn = document.getElementById('refresh-news')

async function loadNews() {
  newsStatus.textContent = 'Loading developer news…'
  newsList.innerHTML = ''
  try {
    const items = await window.sidebar.fetchNews()
    newsStatus.textContent = `${items.length} stories · Hacker News + Dev.to`
    for (const item of items) {
      const card = document.createElement('div')
      card.className = 'news-card'
      const title = document.createElement('div')
      title.className = 'title'
      title.textContent = item.title
      const meta = document.createElement('div')
      meta.className = 'meta'
      const source = document.createElement('span')
      source.className = 'source'
      source.textContent = item.source
      const details = document.createElement('span')
      details.textContent = item.meta || ''
      meta.append(source, details)
      card.append(title, meta)
      card.addEventListener('click', () => window.sidebar.openInTab(item.url))
      newsList.appendChild(card)
    }
  } catch (err) {
    newsStatus.textContent = 'Failed to load news'
    const msg = document.createElement('div')
    msg.className = 'placeholder'
    msg.textContent = String(err?.message || err)
    newsList.appendChild(msg)
  }
}
refreshBtn.addEventListener('click', loadNews)
loadNews()

/* ---------------- AI Space ---------------- */
const aiConfigSummary = document.getElementById('ai-config-summary')
const toggleAiSettingsBtn = document.getElementById('toggle-ai-settings')
const aiSettingsForm = document.getElementById('ai-settings')
const aiProvider = document.getElementById('ai-provider')
const aiBaseUrl = document.getElementById('ai-base-url')
const aiModel = document.getElementById('ai-model')
const aiApiKey = document.getElementById('ai-api-key')
const clearAiKeyBtn = document.getElementById('clear-ai-key')
const aiSaveStatus = document.getElementById('ai-save-status')

const aiMessages = document.getElementById('ai-messages')
const aiForm = document.getElementById('ai-form')
const aiInput = document.getElementById('ai-input')
const aiSendBtn = document.getElementById('ai-send')
const aiStopBtn = document.getElementById('ai-stop')
const aiClearBtn = document.getElementById('ai-clear')

let chatHistory = []
let isStreaming = false
let currentAssistantEl = null
let currentAssistantText = ''

function updateAiSummary(cfg) {
  const keyState = cfg.hasKey ? 'key saved' : 'no key'
  const localNote = /localhost|127\.0\.0\.1/.test(cfg.baseUrl || '') ? ' · local' : ''
  aiConfigSummary.textContent = `${cfg.provider} · ${cfg.model} · ${keyState}${localNote}`
}

async function loadAiConfig() {
  try {
    const cfg = await window.sidebar.getAiConfig()
    aiProvider.value = cfg.provider || 'openai'
    aiBaseUrl.value = cfg.baseUrl || ''
    aiModel.value = cfg.model || ''
    aiApiKey.value = ''
    updateAiSummary(cfg)
  } catch {
    aiConfigSummary.textContent = 'AI config error'
  }
}

toggleAiSettingsBtn.addEventListener('click', () => aiSettingsForm.classList.toggle('hidden'))

aiSettingsForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  aiSaveStatus.textContent = 'Saving…'
  try {
    const cfg = await window.sidebar.saveAiConfig({
      provider: aiProvider.value,
      baseUrl: aiBaseUrl.value,
      model: aiModel.value,
      apiKey: aiApiKey.value,
    })
    aiApiKey.value = ''
    updateAiSummary(cfg)
    aiSaveStatus.textContent = 'Saved'
    setTimeout(() => (aiSaveStatus.textContent = ''), 2000)
  } catch {
    aiSaveStatus.textContent = 'Save failed'
  }
})

clearAiKeyBtn.addEventListener('click', async () => {
  try {
    const cfg = await window.sidebar.clearAiKey()
    aiApiKey.value = ''
    updateAiSummary(cfg)
    aiSaveStatus.textContent = 'Key cleared'
    setTimeout(() => (aiSaveStatus.textContent = ''), 2000)
  } catch {
    aiSaveStatus.textContent = 'Clear failed'
  }
})

function removeEmptyState() {
  const empty = aiMessages.querySelector('.ai-empty')
  if (empty) empty.remove()
}

function appendMessage(role, text, extraClass = '') {
  removeEmptyState()
  const wrap = document.createElement('div')
  wrap.className = `ai-msg ${role} ${extraClass}`.trim()
  wrap.textContent = text
  aiMessages.appendChild(wrap)
  aiMessages.scrollTop = aiMessages.scrollHeight
  return wrap
}

const FENCE = String.fromCharCode(96).repeat(3)
function extractCodeBlocks(text) {
  const re = new RegExp(FENCE + '([a-zA-Z0-9_-]*)\\r?\\n([\\s\\S]*?)' + FENCE, 'g')
  const blocks = []
  let m
  while ((m = re.exec(text)) !== null) {
    if (m[2] && m[2].trim()) blocks.push(m[2].trim())
  }
  return blocks
}

function attachPushToGithub(el, code) {
  if (!code) return
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'ai-push-btn'
  btn.textContent = 'Push this code to GitHub'
  btn.addEventListener('click', () => {
    document.getElementById('git-content').value = code
    switchPanel('git')
    loadGithubConfig()
  })
  el.appendChild(document.createElement('br'))
  el.appendChild(btn)
}

function setStreaming(active) {
  isStreaming = active
  aiSendBtn.disabled = active
  aiStopBtn.disabled = !active
}

async function sendMessage() {
  const text = aiInput.value.trim()
  if (!text || isStreaming) return
  aiInput.value = ''
  chatHistory.push({ role: 'user', content: text })
  appendMessage('user', text)

  currentAssistantText = ''
  currentAssistantEl = appendMessage('assistant', '…')
  setStreaming(true)

  try {
    await window.sidebar.sendAiChat(chatHistory)
  } catch (err) {
    currentAssistantEl.textContent = String(err?.message || err)
    currentAssistantEl.classList.add('error')
    setStreaming(false)
  }
}

window.sidebar.onAiChunk((chunk) => {
  if (!currentAssistantEl) return
  currentAssistantText += chunk
  currentAssistantEl.textContent = currentAssistantText
  aiMessages.scrollTop = aiMessages.scrollHeight
})

window.sidebar.onAiDone(({ aborted }) => {
  if (currentAssistantEl) {
    if (!currentAssistantText) {
      currentAssistantEl.textContent = aborted ? '(stopped)' : '(empty reply)'
    } else {
      const blocks = extractCodeBlocks(currentAssistantText)
      if (blocks.length > 0) attachPushToGithub(currentAssistantEl, blocks[0])
    }
    chatHistory.push({ role: 'assistant', content: currentAssistantText })
  }
  currentAssistantEl = null
  currentAssistantText = ''
  setStreaming(false)
})

window.sidebar.onAiError((message) => {
  if (currentAssistantEl) {
    currentAssistantEl.textContent = message
    currentAssistantEl.classList.add('error')
  } else {
    appendMessage('assistant', message, 'error')
  }
  currentAssistantEl = null
  currentAssistantText = ''
  setStreaming(false)
})

aiForm.addEventListener('submit', (e) => {
  e.preventDefault()
  sendMessage()
})
aiInput.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault()
    sendMessage()
  }
})
aiStopBtn.addEventListener('click', () => window.sidebar.abortAi())
aiClearBtn.addEventListener('click', () => {
  if (isStreaming) window.sidebar.abortAi()
  chatHistory = []
  aiMessages.innerHTML = '<div class="ai-empty">Ask anything. Your key and chats stay on this machine.</div>'
})
loadAiConfig()

/* ---------------- GitHub (M6) ---------------- */
const githubStatus = document.getElementById('github-status')
const githubLogoutBtn = document.getElementById('github-logout')
const githubClientIdInput = document.getElementById('github-client-id')
const saveGithubClientBtn = document.getElementById('save-github-client')
const githubConnectBtn = document.getElementById('github-connect')
const githubDeviceBox = document.getElementById('github-device-box')
const githubUserCodeEl = document.getElementById('github-user-code')
const copyUserCodeBtn = document.getElementById('copy-user-code')
const loadReposBtn = document.getElementById('load-repos')
const repoStatus = document.getElementById('repo-status')
const gitRepoSelect = document.getElementById('git-repo')
const gitBranchInput = document.getElementById('git-branch')
const gitPathInput = document.getElementById('git-path')
const gitMessageInput = document.getElementById('git-message')
const gitContentInput = document.getElementById('git-content')
const gitPreviewBtn = document.getElementById('git-preview')
const gitPushBtn = document.getElementById('git-push')
const gitStatusEl = document.getElementById('git-status')
const gitDiffEl = document.getElementById('git-diff')

let githubClientId = ''

async function loadGithubConfig() {
  try {
    const cfg = await window.sidebar.getGithubConfig()
    githubClientId = cfg.clientId || ''
    githubClientIdInput.value = githubClientId
    if (cfg.user) {
      githubStatus.textContent = `Connected as @${cfg.user.login}`
      githubLogoutBtn.classList.remove('hidden')
    } else {
      githubStatus.textContent = 'Not connected'
      githubLogoutBtn.classList.add('hidden')
    }
  } catch {
    githubStatus.textContent = 'GitHub config error'
  }
}

saveGithubClientBtn.addEventListener('click', async () => {
  const cfg = await window.sidebar.saveGithubConfig({ clientId: githubClientIdInput.value })
  githubClientId = cfg.clientId
  gitStatusEl.textContent = 'Client ID saved'
})

githubConnectBtn.addEventListener('click', async () => {
  gitStatusEl.textContent = 'Requesting device code…'
  await window.sidebar.startGithubFlow(githubClientIdInput.value || githubClientId)
})

window.sidebar.onGithubDeviceCode((info) => {
  githubDeviceBox.classList.remove('hidden')
  githubUserCodeEl.textContent = info.user_code
  gitStatusEl.textContent = 'Enter the code in the GitHub tab that just opened.'
})

copyUserCodeBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(githubUserCodeEl.textContent || '')
    copyUserCodeBtn.textContent = 'Copied!'
    setTimeout(() => (copyUserCodeBtn.textContent = 'Copy code'), 1500)
  } catch {
    // ignore
  }
})

window.sidebar.onGithubAuthSuccess((user) => {
  githubDeviceBox.classList.add('hidden')
  githubStatus.textContent = `Connected as @${user.login}`
  githubLogoutBtn.classList.remove('hidden')
  gitStatusEl.textContent = 'GitHub connected.'
  loadGithubConfig()
})

window.sidebar.onGithubAuthError((msg) => {
  githubDeviceBox.classList.add('hidden')
  gitStatusEl.textContent = `GitHub error: ${msg}`
})

githubLogoutBtn.addEventListener('click', async () => {
  await window.sidebar.githubLogout()
  githubStatus.textContent = 'Not connected'
  githubLogoutBtn.classList.add('hidden')
  gitRepoSelect.innerHTML = '<option value="">Connect GitHub & load repos…</option>'
})

loadReposBtn.addEventListener('click', async () => {
  repoStatus.textContent = 'Loading…'
  try {
    const repos = await window.sidebar.githubListRepos()
    gitRepoSelect.innerHTML = ''
    for (const r of repos) {
      const opt = document.createElement('option')
      opt.value = `${r.owner}/${r.name}`
      opt.textContent = `${r.fullName}${r.private ? ' (private)' : ''}`
      opt.dataset.branch = r.defaultBranch
      gitRepoSelect.appendChild(opt)
    }
    if (repos.length > 0) {
      gitBranchInput.value = repos[0].defaultBranch || 'main'
    }
    repoStatus.textContent = `${repos.length} repos`
  } catch (err) {
    repoStatus.textContent = String(err?.message || err)
  }
})

gitRepoSelect.addEventListener('change', () => {
  const opt = gitRepoSelect.selectedOptions[0]
  if (opt?.dataset?.branch) gitBranchInput.value = opt.dataset.branch
})

function getRepoParts() {
  const val = gitRepoSelect.value || ''
  const [owner, repo] = val.split('/')
  return { owner, repo }
}

gitPreviewBtn.addEventListener('click', async () => {
  const { owner, repo } = getRepoParts()
  const filePath = gitPathInput.value.trim()
  if (!owner || !repo || !filePath) {
    gitStatusEl.textContent = 'Choose a repo and enter a file path first.'
    return
  }
  gitStatusEl.textContent = 'Checking existing file…'
  gitDiffEl.innerHTML = ''
  try {
    const preview = await window.sidebar.githubPreviewFile({
      owner, repo, branch: gitBranchInput.value.trim() || 'main', path: filePath,
    })
    const newContent = gitContentInput.value
    if (!preview.exists) {
      gitStatusEl.textContent = 'New file (does not exist in repo yet).'
      const addLine = document.createElement('div')
      addLine.className = 'diff-add'
      addLine.textContent = '+ (new file): ' + newContent.slice(0, 2000)
      gitDiffEl.appendChild(addLine)
      return
    }
    const oldLines = (preview.oldContent || '').split('\n')
    const newLines = (newContent || '').split('\n')
    const max = Math.max(oldLines.length, newLines.length)
    gitStatusEl.textContent = `Existing file found (${oldLines.length} lines → ${newLines.length} lines).`
    for (let i = 0; i < max; i++) {
      const o = oldLines[i]
      const n = newLines[i]
      if (o === n) {
        if (o !== undefined) {
          const d = document.createElement('div')
          d.className = 'diff-same'
          d.textContent = '  ' + o
          gitDiffEl.appendChild(d)
        }
      } else {
        if (o !== undefined) {
          const d = document.createElement('div')
          d.className = 'diff-del'
          d.textContent = '- ' + o
          gitDiffEl.appendChild(d)
        }
        if (n !== undefined) {
          const d = document.createElement('div')
          d.className = 'diff-add'
          d.textContent = '+ ' + n
          gitDiffEl.appendChild(d)
        }
      }
      if (gitDiffEl.children.length > 400) break
    }
  } catch (err) {
    gitStatusEl.textContent = String(err?.message || err)
  }
})

gitPushBtn.addEventListener('click', async () => {
  const { owner, repo } = getRepoParts()
  const filePath = gitPathInput.value.trim()
  if (!owner || !repo || !filePath) {
    gitStatusEl.textContent = 'Choose a repo and enter a file path first.'
    return
  }
  gitStatusEl.textContent = 'Committing & pushing…'
  try {
    const res = await window.sidebar.githubCommitFile({
      owner, repo,
      branch: gitBranchInput.value.trim() || 'main',
      path: filePath,
      content: gitContentInput.value,
      message: gitMessageInput.value.trim() || 'Update file via Dev Browser',
    })
    gitStatusEl.textContent = res.html_url ? `Pushed successfully: ${res.html_url}` : 'Pushed successfully.'
  } catch (err) {
    gitStatusEl.textContent = String(err?.message || err)
  }
})

loadGithubConfig()

/* ---------------- Deployments (M7) ---------------- */
const deployConnectionStatus = document.getElementById('deploy-connection-status')
const vercelTokenInput = document.getElementById('vercel-token')
const vercelTeamIdInput = document.getElementById('vercel-team-id')
const netlifyTokenInput = document.getElementById('netlify-token')
const saveDeployTokensBtn = document.getElementById('save-deploy-tokens')
const deploySaveStatus = document.getElementById('deploy-save-status')
const deployRefreshBtn = document.getElementById('deploy-refresh')
const deployList = document.getElementById('deploy-list')

async function loadDeploymentsConfig() {
  try {
    const cfg = await window.sidebar.getDeploymentsConfig()
    vercelTeamIdInput.value = cfg.vercelTeamId || ''
    const parts = []
    if (cfg.hasVercel) parts.push('Vercel connected')
    if (cfg.hasNetlify) parts.push('Netlify connected')
    deployConnectionStatus.textContent = parts.length ? parts.join(' · ') : 'No tokens saved'
  } catch {
    deployConnectionStatus.textContent = 'Config error'
  }
}

saveDeployTokensBtn.addEventListener('click', async () => {
  deploySaveStatus.textContent = 'Saving…'
  try {
    const cfg = await window.sidebar.saveDeploymentsConfig({
      vercelToken: vercelTokenInput.value,
      netlifyToken: netlifyTokenInput.value,
      vercelTeamId: vercelTeamIdInput.value,
    })
    vercelTokenInput.value = ''
    netlifyTokenInput.value = ''
    const parts = []
    if (cfg.hasVercel) parts.push('Vercel connected')
    if (cfg.hasNetlify) parts.push('Netlify connected')
    deployConnectionStatus.textContent = parts.length ? parts.join(' · ') : 'No tokens saved'
    deploySaveStatus.textContent = 'Saved'
    setTimeout(() => (deploySaveStatus.textContent = ''), 2000)
    loadDeployments()
  } catch {
    deploySaveStatus.textContent = 'Save failed'
  }
})

function stateClass(state) {
  const s = String(state || '').toLowerCase()
  if (['ready', 'deployed', 'success'].includes(s)) return 'ready'
  if (['error', 'failed', 'canceled', 'cancelled'].includes(s)) return 'error'
  if (['building', 'queued', 'processing', 'uploading', 'enqueued', 'initializing'].includes(s)) return 'building'
  return ''
}

async function loadDeployments() {
  deployList.innerHTML = '<div class="placeholder">Loading deployments…</div>'
  try {
    const { items, errors } = await window.sidebar.listDeployments()
    deployList.innerHTML = ''
    if (errors && errors.length > 0) {
      const errBox = document.createElement('div')
      errBox.className = 'placeholder'
      errBox.textContent = errors.join(' | ')
      deployList.appendChild(errBox)
    }
    if (!items || items.length === 0) {
      const empty = document.createElement('div')
      empty.className = 'placeholder'
      empty.textContent = 'No deployments found. Add a Vercel or Netlify token above.'
      deployList.appendChild(empty)
      return
    }
    for (const d of items) {
      const card = document.createElement('div')
      card.className = 'news-card'

      const title = document.createElement('div')
      title.className = 'title'
      title.textContent = d.project

      const meta = document.createElement('div')
      meta.className = 'meta'

      const left = document.createElement('span')
      left.className = 'source'
      const dot = document.createElement('span')
      dot.className = `deploy-dot ${stateClass(d.state)}`
      left.append(dot, document.createTextNode(`${d.platform} · ${d.state}`))

      const right = document.createElement('span')
      right.textContent = [d.branch, d.target].filter(Boolean).join(' · ')

      meta.append(left, right)
      card.append(title, meta)
      if (d.url) {
        card.addEventListener('click', () => window.sidebar.openInTab(d.url))
      }
      deployList.appendChild(card)
    }
  } catch (err) {
    deployList.innerHTML = ''
    const msg = document.createElement('div')
    msg.className = 'placeholder'
    msg.textContent = String(err?.message || err)
    deployList.appendChild(msg)
  }
}

deployRefreshBtn.addEventListener('click', loadDeployments)
loadDeploymentsConfig()

/* ---------------- Privacy (M8) ---------------- */
const privacyCountEl = document.getElementById('privacy-blocked-count')
const toggleAdblock = document.getElementById('toggle-adblock')
const toggleGpc = document.getElementById('toggle-gpc')
const toggleDnt = document.getElementById('toggle-dnt')
const privacyActiveHostEl = document.getElementById('privacy-active-host')
const privacyAllowBtn = document.getElementById('privacy-allow-site')
const privacyClearBtn = document.getElementById('privacy-clear-data')
const privacyClearStatus = document.getElementById('privacy-clear-status')

let activeHost = ''
let activeAllowlisted = false

function renderPrivacyState(state) {
  if (!state) return
  privacyCountEl.textContent = String(state.blockedCount || 0)
  toggleAdblock.checked = Boolean(state.adblockEnabled)
  toggleGpc.checked = Boolean(state.gpcEnabled)
  toggleDnt.checked = Boolean(state.dntEnabled)
}

async function refreshPrivacyUI() {
  try {
    const state = await window.sidebar.getPrivacyState()
    renderPrivacyState(state)
    const info = await window.sidebar.getActiveTabInfo()
    activeHost = info.host || ''
    activeAllowlisted = Boolean(info.allowlisted)
    privacyActiveHostEl.textContent = activeHost || '(no site)'
    privacyAllowBtn.textContent = activeAllowlisted
      ? 'Block ads on this site again'
      : 'Allow ads on this site'
    privacyAllowBtn.disabled = !activeHost
  } catch {
    // ignore
  }
}

window.sidebar.onPrivacyStats((state) => renderPrivacyState(state))

window.sidebar.onActiveTabInfo((info) => {
  activeHost = info.host || ''
  activeAllowlisted = Boolean(info.allowlisted)
  privacyActiveHostEl.textContent = activeHost || '(no site)'
  privacyAllowBtn.textContent = activeAllowlisted
    ? 'Block ads on this site again'
    : 'Allow ads on this site'
  privacyAllowBtn.disabled = !activeHost
})

toggleAdblock.addEventListener('change', async () => {
  const state = await window.sidebar.updatePrivacySettings({ adblockEnabled: toggleAdblock.checked })
  renderPrivacyState(state)
})
toggleGpc.addEventListener('change', async () => {
  const state = await window.sidebar.updatePrivacySettings({ gpcEnabled: toggleGpc.checked })
  renderPrivacyState(state)
})
toggleDnt.addEventListener('change', async () => {
  const state = await window.sidebar.updatePrivacySettings({ dntEnabled: toggleDnt.checked })
  renderPrivacyState(state)
})

privacyAllowBtn.addEventListener('click', async () => {
  if (!activeHost) return
  const state = await window.sidebar.toggleAllowlist(activeHost)
  renderPrivacyState(state)
  const info = await window.sidebar.getActiveTabInfo()
  activeAllowlisted = Boolean(info.allowlisted)
  privacyAllowBtn.textContent = activeAllowlisted
    ? 'Block ads on this site again'
    : 'Allow ads on this site'
})

privacyClearBtn.addEventListener('click', async () => {
  privacyClearStatus.textContent = 'Clearing…'
  try {
    await window.sidebar.clearBrowsingData()
    privacyClearStatus.textContent = 'Cleared cookies & cache'
    setTimeout(() => (privacyClearStatus.textContent = ''), 2500)
  } catch {
    privacyClearStatus.textContent = 'Clear failed'
  }
})

loadPrivacyInitial()
async function loadPrivacyInitial() {
  try {
    const state = await window.sidebar.getPrivacyState()
    renderPrivacyState(state)
    const info = await window.sidebar.getActiveTabInfo()
    activeHost = info.host || ''
    activeAllowlisted = Boolean(info.allowlisted)
    privacyActiveHostEl.textContent = activeHost || '(no site)'
  } catch {
    // ignore
  }
}