const { app } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const secrets = require('./secrets')

let activeController = null

function configPath() {
  return path.join(app.getPath('userData'), 'ai-config.json')
}

function defaultConfig() {
  return {
    provider: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  }
}

function loadRawConfig() {
  try {
    const p = configPath()
    if (!fs.existsSync(p)) return defaultConfig()
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
    return { ...defaultConfig(), ...parsed }
  } catch {
    return defaultConfig()
  }
}

function getPublicConfig() {
  const cfg = loadRawConfig()
  return {
    provider: cfg.provider,
    baseUrl: cfg.baseUrl,
    model: cfg.model,
    hasKey: secrets.hasSecret('ai_api_key'),
  }
}

function saveConfig({ provider, baseUrl, model, apiKey }) {
  const next = {
    provider: provider === 'gemini' ? 'gemini' : 'openai',
    baseUrl: (baseUrl || '').trim() || (provider === 'gemini'
      ? 'https://generativelanguage.googleapis.com/v1beta'
      : 'https://api.openai.com/v1'),
    model: (model || '').trim() || (provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'),
  }
  fs.mkdirSync(path.dirname(configPath()), { recursive: true })
  fs.writeFileSync(configPath(), JSON.stringify(next, null, 2), 'utf8')

  if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
    secrets.setSecret('ai_api_key', apiKey)
  }
  return getPublicConfig()
}

function clearKey() {
  secrets.deleteSecret('ai_api_key')
  return getPublicConfig()
}

function isLocalUrl(url) {
  try {
    const u = new URL(url)
    return u.hostname === 'localhost' || u.hostname === '127.0.0.1'
  } catch {
    return false
  }
}

async function streamOpenAICompatible({ baseUrl, model, apiKey, messages, onChunk, signal }) {
  const url = baseUrl.replace(/\/+$/, '') + '/chat/completions'
  const headers = { 'Content-Type': 'application/json' }
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`

  const res = await fetch(url, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model,
      messages: messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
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
      } catch {
        // ignore keepalive lines
      }
    }
  }
}

async function streamGemini({ baseUrl, model, apiKey, messages, onChunk, signal }) {
  if (!apiKey) throw new Error('Gemini API key is required.')

  const base = (baseUrl || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
  const url = `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal,
    body: JSON.stringify({
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
    }),
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Gemini request failed (${res.status}): ${text.slice(0, 300)}`)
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
        const parts = json.candidates?.[0]?.content?.parts || []
        for (const p of parts) {
          if (p.text) onChunk(p.text)
        }
      } catch {
        // ignore
      }
    }
  }
}

async function streamChat({ messages, onChunk, onDone, onError }) {
  abortChat()

  const cfg = loadRawConfig()
  const apiKey = secrets.getSecret('ai_api_key')

  if (!apiKey && !isLocalUrl(cfg.baseUrl)) {
    onError('No API key saved. Open AI Settings and add your key (or use a local model like Ollama).')
    return
  }

  const controller = new AbortController()
  activeController = controller

  try {
    if (cfg.provider === 'gemini') {
      await streamGemini({
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        apiKey,
        messages,
        onChunk,
        signal: controller.signal,
      })
    } else {
      await streamOpenAICompatible({
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        apiKey,
        messages,
        onChunk,
        signal: controller.signal,
      })
    }
    onDone(false)
  } catch (err) {
    if (err?.name === 'AbortError') {
      onDone(true)
    } else {
      onError(String(err?.message || err))
    }
  } finally {
    if (activeController === controller) activeController = null
  }
}

function abortChat() {
  if (activeController) {
    activeController.abort()
    activeController = null
  }
}

module.exports = { getPublicConfig, saveConfig, clearKey, streamChat, abortChat }