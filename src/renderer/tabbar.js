const tabsEl = document.getElementById('tabs')
const newTabBtn = document.getElementById('new-tab')
const newPrivateBtn = document.getElementById('new-private-tab')
const omnibox = document.getElementById('omnibox')
const backBtn = document.getElementById('back')
const forwardBtn = document.getElementById('forward')
const reloadBtn = document.getElementById('reload')
const bookmarkBtn = document.getElementById('bookmark-btn')
const paletteBtn = document.getElementById('palette-btn')
const toggleSidebarBtn = document.getElementById('toggle-sidebar')

let state = { activeId: null, tabs: [], canGoBack: false, canGoForward: false, bookmarked: false, placeholder: '' }

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme === 'light' ? 'light' : 'dark'
}
function render() {
  if (state.theme) applyTheme(state.theme)
  tabsEl.innerHTML = ''
  for (const tab of state.tabs) {
    const el = document.createElement('div')
    el.className = 'tab' + (tab.id === state.activeId ? ' active' : '') + (tab.isPrivate ? ' private' : '')
    const title = document.createElement('span')
    title.className = 'title'
    title.textContent = tab.title || (tab.isPrivate ? 'Private Tab' : 'New Tab')
    const close = document.createElement('span')
    close.className = 'close'
    close.textContent = '×'
    close.addEventListener('click', (e) => { e.stopPropagation(); window.tabbar.closeTab(tab.id) })
    el.addEventListener('click', () => window.tabbar.activateTab(tab.id))
    el.append(title, close)
    tabsEl.appendChild(el)
  }
  backBtn.disabled = !state.canGoBack
  forwardBtn.disabled = !state.canGoForward
  bookmarkBtn.textContent = state.bookmarked ? '★' : '☆'
  bookmarkBtn.classList.toggle('active', Boolean(state.bookmarked))
  omnibox.placeholder = state.placeholder || 'Search or enter URL (Ctrl+L)'
  const active = state.tabs.find((t) => t.id === state.activeId)
  if (active && document.activeElement !== omnibox) {
    const isNewTab = active.url && active.url.startsWith('file:') && active.url.toLowerCase().includes('newtab.html')
    omnibox.value = isNewTab ? '' : (active.url || '')
  }
}

window.tabbar.onUpdated((next) => { state = next; render() })
window.tabbar.onThemeChanged((theme) => applyTheme(theme))
window.tabbar.onFocusOmnibox(() => { omnibox.focus(); omnibox.select() })

newTabBtn.addEventListener('click', () => window.tabbar.createTab(null))
newPrivateBtn.addEventListener('click', () => window.tabbar.createPrivateTab())
backBtn.addEventListener('click', () => { if (state.activeId) window.tabbar.goBack(state.activeId) })
forwardBtn.addEventListener('click', () => { if (state.activeId) window.tabbar.goForward(state.activeId) })
reloadBtn.addEventListener('click', () => { if (state.activeId) window.tabbar.reload(state.activeId) })
bookmarkBtn.addEventListener('click', () => window.tabbar.toggleBookmark())
paletteBtn.addEventListener('click', () => window.tabbar.openPalette())
toggleSidebarBtn.addEventListener('click', () => window.tabbar.toggleSidebar())

omnibox.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { omnibox.blur(); return }
  if (e.key !== 'Enter') return
  const value = omnibox.value.trim()
  if (!value) return
  if (state.activeId) window.tabbar.navigateInput(state.activeId, value)
  else window.tabbar.createTab(value)
  omnibox.blur()
})