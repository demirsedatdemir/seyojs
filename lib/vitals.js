// SeyoJs — gerçek kullanıcı hız ölçümü (Core Web Vitals).
// Tarayıcı ölçer (web-vitals), sunucu toplar. Google sıralamada laboratuvar ölçümüne değil,
// gerçek ziyaretçilerin 75. yüzdelik değerine bakar; burada da aynı değer hesaplanır.
// Eşikler: https://web.dev/articles/vitals

/** [iyi sınırı, kötü sınırı] — LCP/INP/TTFB milisaniye, CLS birimsiz */
export const THRESHOLDS = { LCP: [2500, 4000], INP: [200, 500], CLS: [0.1, 0.25], TTFB: [800, 1800] }
const LIMITS = { LCP: 120000, INP: 60000, CLS: 50, TTFB: 120000 }

export const ratingOf = (metric, value) => (value <= THRESHOLDS[metric][0] ? 'iyi' : value <= THRESHOLDS[metric][1] ? 'gelişmeli' : 'zayıf')

/** Sıralı olmayan değerlerin p. yüzdeliği */
export function percentile(values, p) {
  if (!values.length) return undefined
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]
}

/**
 * Bellekte tutulan ölçüm deposu. Sayfa türü (ör. /urun/:slug) ve cihaz başına son `maxSamples` ölçümü saklar.
 * Uç herkese açık olduğu için her şey sınırlıdır: sayfa türü sayısı, ölçüm sayısı, değer aralıkları.
 */
export function createVitals({ maxRoutes = 200, maxSamples = 1000 } = {}) {
  /** "sayfa türü|cihaz|ölçüm" → Map<ölçüm kimliği, değer> (aynı kimlik gelirse güncellenir: CLS ve INP sayfa boyunca değişir) */
  const store = new Map()

  return {
    /** Tarayıcıdan gelen gövdeyi işler; kabul edilen ölçüm sayısını döner */
    record(body) {
      if (!body || typeof body !== 'object' || !Array.isArray(body.metrics)) return 0
      const route = typeof body.route === 'string' && /^\/[\w\-/:*.]{0,80}$/.test(body.route) ? body.route : undefined
      const device = body.device === 'mobil' ? 'mobil' : 'masaüstü'
      if (!route) return 0
      let accepted = 0
      for (const m of body.metrics.slice(0, 8)) {
        if (!m || !(m.name in THRESHOLDS) || typeof m.value !== 'number' || !Number.isFinite(m.value) || m.value < 0 || m.value > LIMITS[m.name]) continue
        if (typeof m.id !== 'string' || m.id.length > 64) continue
        const key = `${route}|${device}|${m.name}`
        let samples = store.get(key)
        if (!samples) {
          if (store.size >= maxRoutes * 8) continue
          store.set(key, (samples = new Map()))
        }
        samples.delete(m.id)
        samples.set(m.id, m.value)
        if (samples.size > maxSamples) samples.delete(samples.keys().next().value)
        accepted++
      }
      return accepted
    },

    /** Sayfa türü ve cihaz başına 75. yüzdelik değerler */
    summary() {
      return [...store.entries()]
        .map(([key, samples]) => {
          const [route, device, metric] = key.split('|')
          const p75 = percentile([...samples.values()], 75)
          return { route, device, metric, p75: metric === 'CLS' ? Math.round(p75 * 1000) / 1000 : Math.round(p75), rating: ratingOf(metric, p75), samples: samples.size }
        })
        .sort((a, b) => a.route.localeCompare(b.route) || a.device.localeCompare(b.device) || a.metric.localeCompare(b.metric))
    },
  }
}
