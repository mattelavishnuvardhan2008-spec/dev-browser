const tabsEl = document.getElementById('tabs')
const newTabBtn = document.getElementById('new-tab')
const omnibox = document.getElementById('omnibox')
const backBtn = document.getElementById('back')
const forwardBtn = document.getElementById('forward')
const reloadBtn = document.getElementById('reload')
const toggleSidebarBtn = document.getElementById('toggle-sidebar')

let state = { activeId: null, tabs: [], canGoBack: false, canGoForward: false }

function render() {
  tabsEl.innerHTML = ''

  for (const tab of state.tabs) {
    const el = document.createElement('div')
    el.className = 'tab' + (tab.id === state.activeId ? ' active' : '')

    const title = document.createElement('span')
    title.className = 'title'
    title.textContent = tab.title || 'New Tab'

    const close = document.createElement('span')
    close.className = 'close'
    close.textContent = '×'
    close.addEventListener('click', (e) => {
      e.stopPropagation()
      window.tabbar.closeTab(tab.id)
    })

    el.addEventListener('click', () => window.tabbar.activateTab(tab.id))
    el.append(title, close)
    tabsEl.appendChild(el)
  }

  backBtn.disabled = !state.canGoBack
  forwardBtn.disabled = !state.canGoForward

  const active = state.tabs.find((t) => t.id === state.activeId)
  if (active && document.activeElement !== omnibox) {
    omnibox.value = active.url || ''
  }
}

window.tabbar.onUpdated((next) => {
  state = next
  render()
})

window.tabbar.onFocusOmnibox(() => {
  omnibox.focus()
  omnibox.select()
})

newTabBtn.addEventListener('click', () => {
  window.tabbar.createTab('https://example.com')
})

backBtn.addEventListener('click', () => {
  if (state.activeId) window.tabbar.goBack(state.activeId)
})

forwardBtn.addEventListener('click', () => {
  if (state.activeId) window.tabbar.goForward(state.activeId)
})

reloadBtn.addEventListener('click', () => {
  if (state.activeId) window.tabbar.reload(state.activeId)
})

toggleSidebarBtn.addEventListener('click', () => {
  window.tabbar.toggleSidebar()
})

omnibox.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return
  let value = omnibox.value.trim()
  if (!value) return

  if (!/^https?:\/\//i.test(value)) {
    const looksLikeUrl = /^[^\s]+\.[^\s]+/.test(value)
    value = looksLikeUrl
      ? 'https://' + value
      : 'https://duckduckgo.com/?q=' + encodeURIComponent(value)
  }

  if (state.activeId) window.tabbar.navigate(state.activeId, value)
  else window.tabbar.createTab(value)

  omnibox.blur()
})