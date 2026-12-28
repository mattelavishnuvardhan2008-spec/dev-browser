const searchForm = document.getElementById('search-form')
const searchInput = document.getElementById('search-input')
const engineSelect = document.getElementById('engine-select')
const bookmarksGrid = document.getElementById('bookmarks-grid')
const privateBadge = document.getElementById('private-badge')
const blockedCount = document.getElementById('blocked-count')
const versionLabel = document.getElementById('version-label')

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

function renderBookmarks(bookmarks) {
  bookmarksGrid.innerHTML = ''
  if (!bookmarks || bookmarks.length === 0) {
    const d = document.createElement('div')
    d.className = 'empty-hint'
    d.textContent = 'No bookmarks yet. Press Ctrl+D on any page to save it.'
    bookmarksGrid.appendChild(d)
    return
  }
  for (const bm of bookmarks) {
    const card = document.createElement('div')
    card.className = 'bookmark-card'
    const t = document.createElement('div')
    t.className = 'bm-title'
    t.textContent = bm.title || bm.url
    const h = document.createElement('div')
    h.className = 'bm-host'
    h.textContent = hostOf(bm.url)
    card.append(t, h)
    card.addEventListener('click', () => window.newtab.openUrl(bm.url))
    bookmarksGrid.appendChild(card)
  }
}

function applyState(s) {
  if (!s) return
  document.documentElement.dataset.theme = s.theme === 'light' ? 'light' : 'dark'
  document.title = s.isPrivate ? 'Private Tab' : 'New Tab'
  privateBadge.classList.toggle('hidden', !s.isPrivate)

  const prevEngine = engineSelect.value
  engineSelect.innerHTML = ''
  for (const eng of s.engines || []) {
    const opt = document.createElement('option')
    opt.value = eng.id
    opt.textContent = eng.name
    engineSelect.appendChild(opt)
  }
  engineSelect.value =
    prevEngine && [...engineSelect.options].some((o) => o.value === prevEngine)
      ? prevEngine
      : s.engine

  renderBookmarks(s.bookmarks)
  blockedCount.textContent = String(s.blockedCount || 0)
  versionLabel.textContent = s.version ? `v${s.version}` : ''
}

searchForm.addEventListener('submit', (e) => {
  e.preventDefault()
  const input = searchInput.value.trim()
  if (!input) return
  window.newtab.submit({ input, engine: engineSelect.value })
  searchInput.value = ''
})

window.newtab.getState().then(applyState)
window.newtab.onState(applyState)