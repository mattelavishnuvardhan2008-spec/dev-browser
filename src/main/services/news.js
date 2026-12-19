async function fetchWithTimeout(url, ms = 8000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

async function getHackerNews(limit = 8) {
  const ids = await fetchWithTimeout('https://hacker-news.firebaseio.com/v0/topstories.json')
  const topIds = ids.slice(0, limit)
  const items = await Promise.all(
    topIds.map((id) =>
      fetchWithTimeout(`https://hacker-news.firebaseio.com/v0/item/${id}.json`)
        .catch(() => null)
    )
  )
  return items
    .filter((item) => item && item.title && item.url)
    .map((item) => ({
      title: item.title,
      url: item.url,
      source: 'Hacker News',
      meta: `${item.score || 0} points · ${item.by || 'unknown'}`,
    }))
}

async function getDevTo(limit = 8) {
  const articles = await fetchWithTimeout(`https://dev.to/api/articles?per_page=${limit}`)
  return articles.map((a) => ({
    title: a.title,
    url: a.url,
    source: 'Dev.to',
    meta: `${a.positive_reactions_count || 0} reactions · ${a.user?.name || 'dev'}`,
  }))
}

async function getDevNews() {
  const [hn, devto] = await Promise.allSettled([getHackerNews(), getDevTo()])

  const results = []
  if (hn.status === 'fulfilled') results.push(...hn.value)
  if (devto.status === 'fulfilled') results.push(...devto.value)

  if (results.length === 0) {
    throw new Error('Could not load news. Check your internet connection.')
  }

  // Interleave HN and Dev.to so both show near the top
  const hnList = hn.status === 'fulfilled' ? hn.value : []
  const devList = devto.status === 'fulfilled' ? devto.value : []
  const mixed = []
  const max = Math.max(hnList.length, devList.length)
  for (let i = 0; i < max; i++) {
    if (hnList[i]) mixed.push(hnList[i])
    if (devList[i]) mixed.push(devList[i])
  }

  return mixed
}

module.exports = { getDevNews }