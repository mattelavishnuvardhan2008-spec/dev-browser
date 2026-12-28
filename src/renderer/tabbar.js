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
const winMinBtn = document.getElementById('win-min')
const winMaxBtn = document.getElementById('win-max')
const winCloseBtn = document.getElementById('win-close')
const findBar = document.getElementById('find-bar')
const findInput = document.getElementById('find-input')
const findCount = document.getElementById('find-count')
const findPrev = document.getElementById('find-prev')
const findNext = document.getElementById('find-next')
const findClose = document.getElementById('find-close')

if (/Mac/i.test(navigator.platform)) document.body.classList.add('is-mac')

let state = {
  activeId: null,
  tabs: [],
  canGoBack: false,
  canGoForward: false,
  bookmarked: false,
  placeholder: '',
}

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

    if (tab.audible || tab.muted) {
      const mute = document.createElement('span')
      mute.className = 'mute'
      mute.textContent = tab.muted ? '🔇' : '🔊'
      mute.style.filter = 'grayscale(1)'
      mute.addEventListener('click', (e) => {
        e.stopPropagation()
        window.tabbar.toggleMute(tab.id)
      })
      el.appendChild(title)
      el.appendChild(mute)
    } else {
      el.appendChild(title)
    }

    const close = document.createElement('span')
    close.className = 'close'
    close.textContent = '×'
    close.addEventListener('click', (e) => {
      e.stopPropagation()
      window.tabbar.closeTab(tab.id)
    })

    el.addEventListener('click', () => window.tabbar.activateTab(tab.id))
    el.addEventListener('dblclick', () => window.tabbar.duplicateTab(tab.id))
    el.appendChild(close)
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
    const isErr = active.url && active.url.startsWith('file:') && active.url.toLowerCase().includes('error.html')
    omnibox.value = isNewTab || isErr ? '' : (active.url || '')
  }
}

window.tabbar.onUpdated((next) => { state = next; render() })
window.tabbar.onThemeChanged((theme) => applyTheme(theme))
window.tabbar.onFocusOmnibox(() => { omnibox.focus(); omnibox.select() })
window.tabbar.onOpenFind(() => {
  findBar.classList.remove('hidden')
  findInput.focus()
  findInput.select()
})
window.tabbar.onFindResult((res) => {
  findCount.textContent = `${res.activeMatchOrdinal || 0}/${res.matches || 0}`
})
window.tabbar.onWinMaximized(({ maximized }) => {
  winMaxBtn.textContent = maximized ? '❐' : '□'
})

newTabBtn.addEventListener('click', () => window.tabbar.createTab(null))
newPrivateBtn.addEventListener('click', () => window.tabbar.createPrivateTab())
backBtn.addEventListener('click', () => { if (state.activeId) window.tabbar.goBack(state.activeId) })
forwardBtn.addEventListener('click', () => { if (state.activeId) window.tabbar.goForward(state.activeId) })
reloadBtn.addEventListener('click', () => { if (state.activeId) window.tabbar.reload(state.activeId) })
bookmarkBtn.addEventListener('click', () => window.tabbar.toggleBookmark())
paletteBtn.addEventListener('click', () => window.tabbar.openPalette())
toggleSidebarBtn.addEventListener('click', () => window.tabbar.toggleSidebar())
winMinBtn.addEventListener('click', () => window.tabbar.winMinimize())
winMaxBtn.addEventListener('click', () => window.tabbar.winMaximize())
winCloseBtn.addEventListener('click', () => window.tabbar.winClose())

omnibox.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { omnibox.blur(); return }
  if (e.key !== 'Enter') return
  const value = omnibox.value.trim()
  if (!value) return
  if (state.activeId) window.tabbar.navigateInput(state.activeId, value)
  else window.tabbar.createTab(value)
  omnibox.blur()
})

function runFind(forward) {
  const q = findInput.value
  if (!q) {
    findCount.textContent = '0/0'
    return
  }
  window.tabbar.findStart(q, forward)
}

findInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    runFind(!e.shiftKey)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    findClose.click()
  }
})
findNext.addEventListener('click', () => runFind(true))
findPrev.addEventListener('click', () => runFind(false))
findClose.addEventListener('click', () => {
  window.tabbar.findStop()
  findBar.classList.add('hidden')
  findInput.value = ''
  findCount.textContent = '0/0'
})