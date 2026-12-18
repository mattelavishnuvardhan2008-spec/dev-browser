const tabsEl = document.getElementById('tabs')
const newTabBtn = document.getElementById('new-tab')
const omnibox = document.getElementById('omnibox')

let state = { activeId: null, tabs: [] }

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

  const active = state.tabs.find((t) => t.id === state.activeId)
  if (active && document.activeElement !== omnibox) {
    omnibox.value = active.url || ''
  }
}

window.tabbar.onUpdated((next) => {
  state = next
  render()
})

newTabBtn.addEventListener('click', () => {
  window.tabbar.createTab('https://example.com')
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