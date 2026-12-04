// SeyoJs — tarama kaydı: arama motoru ve paylaşım botlarının hangi sayfayı ne zaman istediğini,
// hangi yanıtı aldığını tutar. Botların 404/5xx aldığı adresler dizinleme sorunlarının ilk işaretidir.
// Not: bot, User-Agent başlığından tanınır; bu başlık taklit edilebilir (ters DNS doğrulaması yapılmaz).

const BOTS = [
  ['Googlebot-Image', /Googlebot-Image/i],
  ['Google-InspectionTool', /Google-InspectionTool/i],
  ['Storebot-Google', /Storebot-Google/i],
  ['AdsBot-Google', /AdsBot-Google/i],
  ['Googlebot', /Googlebot/i],
  ['Bingbot', /bingbot/i],
  ['YandexBot', /Yandex(Bot|Images)/i],
  ['DuckDuckBot', /DuckDuckBot/i],
  ['Applebot', /Applebot/i],
  ['GPTBot', /GPTBot|OAI-SearchBot|ChatGPT-User/i],
  ['ClaudeBot', /ClaudeBot|Claude-User|Claude-SearchBot/i],
  ['PerplexityBot', /PerplexityBot/i],
  ['Facebook', /facebookexternalhit|meta-externalagent/i],
  ['Twitter', /Twitterbot/i],
  ['LinkedIn', /LinkedInBot/i],
  ['WhatsApp', /WhatsApp/i],
]

export const botOf = (userAgent = '') => BOTS.find(([, pattern]) => pattern.test(userAgent))?.[0]

export function createCrawlLog({ recent = 200, problems = 200 } = {}) {
  /** bot → { hits, ok, redirect, notFound, error, lastSeen } */
  const bots = new Map()
  /** Botların hata aldığı adresler: "durum yol" → { status, path, hits, bot, lastSeen } */
  const failed = new Map()
  const last = []

  return {
    record({ userAgent, path, status, ms, now = Date.now() }) {
      const bot = botOf(userAgent)
      if (!bot) return false
      const time = new Date(now).toISOString()
      const entry = bots.get(bot) ?? { hits: 0, ok: 0, redirect: 0, notFound: 0, error: 0, lastSeen: time }
      entry.hits++
      entry.lastSeen = time
      if (status >= 500) entry.error++
      else if (status === 404 || status === 410) entry.notFound++
      else if (status >= 300 && status < 400 && status !== 304) entry.redirect++
      else entry.ok++
      bots.set(bot, entry)

      if (status >= 400) {
        const key = `${status} ${path}`
        const problem = failed.get(key) ?? { status, path, hits: 0, bot, lastSeen: time }
        problem.hits++
        problem.bot = bot
        problem.lastSeen = time
        failed.delete(key)
        failed.set(key, problem)
        if (failed.size > problems) failed.delete(failed.keys().next().value)
      }

      last.push({ time, bot, path, status, ms })
      if (last.length > recent) last.shift()
      return true
    },

    summary() {
      return {
        bots: Object.fromEntries(bots),
        problems: [...failed.values()].sort((a, b) => b.hits - a.hits),
        recent: [...last].reverse(),
      }
    },
  }
}
