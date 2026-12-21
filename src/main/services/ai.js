const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const secrets = require('./secrets')

let activeController = null
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

function configPath() { return path.join(app.getPath('userData'), 'ai-config.json') }
function defaultConfig() { return { provider: 'openai', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' } }
function loadRawConfig() {
  try {
    const p = configPath()
    const cfg = fs.existsSync(p) ? { ...defaultConfig(), ...JSON.parse(fs.readFileSync(p, 'utf8')) } : defaultConfig()
    if (cfg.provider === 'gemini' && (!cfg.model || cfg.model === 'gemini-2.5-flash' || cfg.model === 'gemini-flash-latest')) {
      cfg.model = 'gemini-3.5-flash-lite'
    }
    return cfg
  } catch { return defaultConfig() }
}
async function getPublicConfig() {
  const cfg = loadRawConfig()
  return { provider: cfg.provider, baseUrl: cfg.baseUrl, model: cfg.model, hasKey: await secrets.hasSecret('ai_api_key') }
}
async function saveConfig({ provider, baseUrl, model, apiKey } = {}) {
  const prov = provider === 'gemini' ? 'gemini' : 'openai'
  const next = {
    provider: prov,
    baseUrl: (baseUrl || '').trim() || (prov === 'gemini' ? 'https://generativelanguage.googleapis.com/v1beta' : 'https://api.openai.com/v1'),
    model: (model || '').trim() || (prov === 'gemini' ? 'gemini-3.5-flash-lite' : 'gpt-4o-mini'),
  }
  fs.mkdirSync(path.dirname(configPath()), { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf8')
  if (typeof apiKey === 'string' && apiKey.trim()) await secrets.setSecret('ai_api_key', apiKey)
  return await getPublicConfig()
}
async function clearKey() {
  await secrets.deleteSecret('ai_api_key')
  return await getPublicConfig()
}
function isLocalUrl(url) {
  try {
    const u = new URL(url)
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1'
  } catch { return false }
}
async function streamOpenAICompatible({ baseUrl, model, apiKey, messages, onChunk, signal }) {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions'
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`
  const res = await fetch(url, {
    method: 'POST', headers, signal,
    body: JSON.stringify({
      model,
      messages: messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content })),
      stream: true,
    }),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`AI request failed (${res.status}): ${text.slice(0, 300)}`)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      try {
        const json = JSON.parse(data)
        const delta = json.choices?.[0]?.delta?.content
        if (delta) onChunk(delta)
      } catch {}
    }
  }
}
function abortError() {
  const e = new Error('Aborted')
  e.name = 'AbortError'
  return e
}
async function streamGemini({ baseUrl, model, apiKey, messages, onChunk, signal }) {
  if (!apiKey) throw new Error('Gemini API key is required.')
  const base = (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
  const url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`
  const body = JSON.stringify({
    contents: messages.map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
  })
  const maxRetries = 3
  let res = null
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal, body,
    })
    if (res.ok) break
    const text = await res.text().catch(() => '')
    const transient = [408, 500, 502, 503].includes(res.status)
    if (!transient || attempt === maxRetries) {
      throw new Error(`Gemini request failed (${res.status}): ${text.slice(0, 300)}`)
    }
    const retryAfter = Number(res.headers.get('retry-after') || 0)
    const delay = retryAfter > 0 ? retryAfter * 1000 : 1000 * Math.pow(2, attempt) + Math.floor(Math.random() * 400)
    await wait(delay)
    if (signal && signal.aborted) throw abortError()
  }
  if (!res.ok) throw new Error(`Gemini request failed (${res.status})`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''
    for (const rawLine of lines) {
      const line = rawLine.trim()
      if (!line.startsWith('data:')) continue
      const data = line.slice(5).trim()
      if (!data || data === '[DONE]') continue
      try {
        const json = JSON.parse(data)
        const parts = json.candidates?.[0]?.content?.parts || []
        for (const p of parts) if (p.text) onChunk(p.text)
      } catch {}
    }
  }
}
async function streamChat({ messages, onChunk, onDone, onError }) {
  abortChat()
  const cfg = loadRawConfig()
  const apiKey = await secrets.getSecret('ai_api_key')
  if (!apiKey && !isLocalUrl(cfg.baseUrl)) {
    onError('No API key saved. Open AI Settings and add your key (or use local Ollama).')
    return
  }
  const controller = new AbortController()
  activeController = controller
  try {
    if (cfg.provider === 'gemini') {
      await streamGemini({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey, messages, onChunk, signal: controller.signal })
    } else {
      await streamOpenAICompatible({ baseUrl: cfg.baseUrl, model: cfg.model, apiKey, messages, onChunk, signal: controller.signal })
    }
    onDone(false)
  } catch (err) {
    if (err?.name === 'AbortError') onDone(true)
    else onError(String(err?.message || err))
  } finally {
    if (activeController === controller) activeController = null
  }
}
function abortChat() {
  if (activeController) { activeController.abort(); activeController = null }
}

module.exports = { getPublicConfig, saveConfig, clearKey, streamChat, abortChat }