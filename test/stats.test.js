import { describe, expect, it } from 'vitest'
import { botOf, createCrawlLog } from '../lib/crawl.js'
import { createVitals, percentile, ratingOf } from '../lib/vitals.js'

describe('hız ölçümü', () => {
  it('75. yüzdeliği ve değerlendirmeyi hesaplar', () => {
    expect(percentile([100, 200, 300, 400], 75)).toBe(300)
    expect(percentile([], 75)).toBeUndefined()
    expect(ratingOf('LCP', 2400)).toBe('iyi')
    expect(ratingOf('INP', 350)).toBe('gelişmeli')
    expect(ratingOf('CLS', 0.3)).toBe('zayıf')
  })

  it('ölçümleri sayfa türü ve cihaza göre toplar; aynı kimlik güncellenir', () => {
    const vitals = createVitals()
    const send = (id, value) => vitals.record({ route: '/urun/:slug', device: 'mobil', metrics: [{ name: 'LCP', value, id }] })
    send('a', 1000)
    send('b', 2000)
    send('c', 5000)
    send('c', 3000)
    expect(vitals.summary()).toEqual([{ route: '/urun/:slug', device: 'mobil', metric: 'LCP', p75: 3000, rating: 'gelişmeli', samples: 3 }])
  })

  it('geçersiz gövdeyi ve aralık dışı değerleri almaz; ölçüm sayısı sınırlıdır', () => {
    const vitals = createVitals({ maxSamples: 2 })
    expect(vitals.record(null)).toBe(0)
    expect(vitals.record({ route: '<script>', metrics: [{ name: 'LCP', value: 1, id: 'a' }] })).toBe(0)
    expect(vitals.record({ route: '/', metrics: [{ name: 'XYZ', value: 1, id: 'a' }, { name: 'LCP', value: -1, id: 'b' }, { name: 'CLS', value: 999, id: 'c' }, { name: 'LCP', value: NaN, id: 'd' }] })).toBe(0)
    for (const id of ['a', 'b', 'c']) vitals.record({ route: '/', metrics: [{ name: 'LCP', value: 100, id }] })
    expect(vitals.summary()[0].samples).toBe(2)
  })
})

describe('tarama kaydı', () => {
  it('botları tanır, ziyaretçiyi kaydetmez', () => {
    expect(botOf('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).toBe('Googlebot')
    expect(botOf('Googlebot-Image/1.0')).toBe('Googlebot-Image')
    expect(botOf('Mozilla/5.0 (compatible; bingbot/2.0)')).toBe('Bingbot')
    expect(botOf('Mozilla/5.0 (Macintosh) Safari/605.1.15')).toBeUndefined()
    expect(createCrawlLog().record({ userAgent: 'Mozilla/5.0 Safari', path: '/', status: 200, ms: 3 })).toBe(false)
  })

  it('durumları sayar ve hata alan adresleri öne çıkarır', () => {
    const log = createCrawlLog()
    const hit = (path, status) => log.record({ userAgent: 'Googlebot/2.1', path, status, ms: 5, now: 0 })
    hit('/', 200)
    hit('/eski', 301)
    hit('/yok', 404)
    hit('/yok', 404)
    hit('/bozuk', 500)
    const { bots, problems, recent } = log.summary()
    expect(bots.Googlebot).toMatchObject({ hits: 5, ok: 1, redirect: 1, notFound: 2, error: 1 })
    expect(problems[0]).toMatchObject({ path: '/yok', status: 404, hits: 2 })
    expect(recent[0].path).toBe('/bozuk')
  })
})
