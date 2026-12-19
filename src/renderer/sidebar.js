const newsList = document.getElementById('news-list')
const newsStatus = document.getElementById('news-status')
const refreshBtn = document.getElementById('refresh-news')
const closeBtn = document.getElementById('close-sidebar')
const panelTabs = document.querySelectorAll('.panel-tab')
const panels = document.querySelectorAll('.panel')

function switchPanel(name) {
  panelTabs.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.panel === name)
  })
  panels.forEach((p) => {
    p.classList.toggle('active', p.id === `panel-${name}`)
  })
}

panelTabs.forEach((btn) => {
  btn.addEventListener('click', () => switchPanel(btn.dataset.panel))
})

closeBtn.addEventListener('click', () => window.sidebar.closeSidebar())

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