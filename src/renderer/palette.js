const input = document.getElementById('palette-input')
const list = document.getElementById('palette-list')
let state = null
let items = []
let selected = 0

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark'
}
const PANEL_LABELS = {
  news: 'Open Dev News', ai: 'Open AI Space', git: 'Open GitHub / Git',
  deploy: 'Open Deployments', privacy: 'Open Privacy', marks: 'Open Bookmarks & History', settings: 'Open Settings',
}
function buildItems() {
  const q = input.value.trim()
  const out = []
  if (q) {
    out.push({
      label: `Search or open: ${q}`,
      sub: state?.activeIsPrivate ? 'Private · Startpage' : 'Normal · Brave',
      action: 'submit', payload: { input: q },
    })
  }
  out.push({ label: 'New Tab', sub: 'Ctrl+T', action: 'new-tab' })
  out.push({ label: 'New Private Tab', sub: 'Ctrl+Shift+N', action: 'new-private-tab' })
  out.push({ label: 'Toggle Sidebar', sub: '', action: 'toggle-sidebar' })
  for (const panel of state?.panels || []) {
    if (q && !PANEL_LABELS[panel].toLowerCase().includes(q.toLowerCase())) continue
    out.push({ label: PANEL_LABELS[panel], sub: 'Sidebar panel', action: 'open-panel', payload: { panel } })
  }
  for (const tab of state?.tabs || []) {
    if (q && !String(tab.title || tab.url || '').toLowerCase().includes(q.toLowerCase())) continue
    out.push({
      label: tab.title || tab.url || 'Tab',
      sub: (tab.isPrivate ? '◐ Private · ' : '') + (tab.url || ''),
      action: 'switch-tab', payload: { id: tab.id },
    })
  }
  return out
}
function render() {
  items = buildItems()
  if (selected >= items.length) selected = Math.max(0, items.length - 1)
  list.innerHTML = ''
  items.forEach((item, idx) => {
    const el = document.createElement('div')
    el.className = 'palette-item' + (idx === selected ? ' selected' : '')
    const l = document.createElement('span')
    l.className = 'label'; l.textContent = item.label
    const s = document.createElement('span')
    s.className = 'sub'; s.textContent = item.sub || ''
    el.append(l, s)
    el.addEventListener('mousemove', () => { if (selected !== idx) { selected = idx; render() } })
    el.addEventListener('click', () => runItem(item))
    list.appendChild(el)
  })
}
async function runItem(item) {
  if (!item) return
  await window.palette.run({ action: item.action, payload: item.payload })
}
window.palette.onOpened((s) => {
  state = s
  applyTheme(s.theme)
  input.value = ''
  selected = 0
  render()
  input.focus()
})
window.palette.onState((s) => { state = s; render() })
window.palette.onThemeChanged((t) => applyTheme(t))
window.palette.getState().then((s) => { state = s; applyTheme(s.theme); render() })

input.addEventListener('input', () => { selected = 0; render() })
input.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); window.palette.close(); return }
  if (e.key === 'Escape') { e.preventDefault(); window.palette.close(); return }
  if (e.key === 'ArrowDown') { e.preventDefault(); selected = Math.min(items.length - 1, selected + 1); render(); return }
  if (e.key === 'ArrowUp') { e.preventDefault(); selected = Math.max(0, selected - 1); render(); return }
  if (e.key === 'Enter') { e.preventDefault(); runItem(items[selected]) }
})