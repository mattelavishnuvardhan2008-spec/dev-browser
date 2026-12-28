const params = new URLSearchParams(location.search)
const code = params.get('code') || ''
const desc = params.get('desc') || 'Could not load page.'
const target = params.get('url') || ''
const theme = params.get('theme') || 'dark'

document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark'
document.getElementById('err-desc').textContent = `${desc}${code ? ` (${code})` : ''}`
document.getElementById('err-url').textContent = target

document.getElementById('err-retry').addEventListener('click', () => {
  if (target) location.href = target
  else history.back()
})