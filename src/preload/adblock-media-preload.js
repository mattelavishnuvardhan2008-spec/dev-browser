const { contextBridge } = require('electron')

try {
  contextBridge.executeInMainWorld({
    func: () => {
      const host = (location.hostname || '').toLowerCase()
      const isMediaSite =
        host.includes('youtube.com') ||
        host.includes('youtu.be') ||
        host.includes('music.youtube.com') ||
        host.includes('twitch.tv') ||
        host.includes('spotify.com')

      const AD_KEYS = ['adPlacements', 'playerAds', 'adSlots', 'playerAdParams', 'adBreakHeartbeatParams']

      const stripAds = (obj) => {
        if (!obj || typeof obj !== 'object') return obj
        for (const k of AD_KEYS) {
          if (k in obj) {
            try { delete obj[k] } catch {}
          }
        }
        for (const key of ['playerResponse', 'contents', 'response', 'data']) {
          if (obj[key] && typeof obj[key] === 'object') stripAds(obj[key])
        }
        return obj
      }

      const origParse = JSON.parse
      JSON.parse = function (text, reviver) {
        const data = origParse.call(this, text, reviver)
        try {
          if (typeof text === 'string' && /adPlacements|playerAds|adSlots|playerAdParams/.test(text)) {
            stripAds(data)
          }
        } catch {}
        return data
      }

      const origFetch = window.fetch
      window.fetch = async function (...args) {
        const res = await origFetch.apply(this, args)
        const url = typeof args[0] === 'string' ? args[0] : (args[0]?.url || '')
        if (/youtubei\/v1\/(player|next)|youtube\.com|twitch\.tv|spotify\.com/.test(url)) {
          try {
            const clone = res.clone()
            const text = await clone.text()
            if (/adPlacements|playerAds|adSlots|playerAdParams/.test(text)) {
              const cleaned = stripAds(origParse(text))
              return new Response(JSON.stringify(cleaned), {
                status: res.status,
                statusText: res.statusText,
                headers: res.headers,
              })
            }
          } catch {}
        }
        return res
      }

      if (isMediaSite) {
        const injectCosmetic = () => {
          if (!document.documentElement) return
          const style = document.createElement('style')
          style.textContent = `
            ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer, ytd-promoted-sparkles-web-renderer,
            ytd-companion-slot-renderer, ytd-action-companion-ad-renderer, ytd-banner-promo-renderer,
            ytmusic-mealbar-promo-renderer, ytmusic-popup-container tp-yt-paper-dialog:has(ytmusic-mealbar-promo-renderer),
            .ytp-ad-module, .ytp-ad-overlay-container, .ytp-ad-image-overlay, #player-ads, #masthead-ad,
            ytd-rich-item-renderer:has(ytd-ad-slot-renderer),
            [data-a-target="video-ad-countdown"], .ad-banner, .ad-container, .promoted-tweet {
              display: none !important;
            }
          `
          document.documentElement.appendChild(style)
        }
        if (document.documentElement) injectCosmetic()
        else document.addEventListener('DOMContentLoaded', injectCosmetic, { once: true })

        const skipAds = () => {
          const adShowing =
            document.querySelector('.ad-showing, .ytp-ad-player-overlay, .ytp-ad-module') ||
            document.querySelector('[data-a-target="video-ad-countdown"]')
          document.querySelectorAll('video').forEach((v) => {
            if (adShowing || (v.duration && v.currentTime > 0 && /Ad\s*[·:]|Advertisement/.test(document.body?.innerText || ''))) {
              v.muted = true
              try { v.playbackRate = 16 } catch {}
              if (isFinite(v.duration) && v.duration - v.currentTime > 0.15) {
                try { v.currentTime = v.duration } catch {}
              }
            } else if (v.muted && !adShowing) {
              v.muted = false
              try { v.playbackRate = 1 } catch {}
            }
          })
        }
        setInterval(skipAds, 400)
        document.addEventListener('DOMContentLoaded', skipAds, { once: true })
      }
    },
  })
} catch {}