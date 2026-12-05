import { describe, expect, it } from 'vitest'
import { originOf, targetOf } from '../lib/server.js'

describe('istek hedefi', () => {
  it('olağan yolları çözer', () => {
    expect(targetOf('/urunler?sayfa=2').pathname).toBe('/urunler')
    expect(targetOf('/urunler?sayfa=2').search).toBe('?sayfa=2')
    expect(targetOf('/a//b/').pathname).toBe('/a//b/')
    expect(targetOf(undefined).pathname).toBe('/')
  })

  it('alan adı gibi yorumlanan ya da bozuk hedefleri reddeder (açık yönlendirme)', () => {
    for (const raw of ['//evil.com/', '//a//evil.com/', '/\\evil.com/', '//', 'http://evil.com/', '*', '']) expect(targetOf(raw), raw).toBeUndefined()
  })
})

describe('site adresi', () => {
  const req = (headers) => ({ headers })

  it('siteUrl verilmişse istek başlıklarına bakmaz', () => {
    expect(originOf(req({ host: 'evil.com' }), 'https://site.com')).toBe('https://site.com')
  })

  it('X-Forwarded-Host yalnızca trustProxy açıkken dikkate alınır', () => {
    const headers = { host: 'site.com', 'x-forwarded-host': 'evil.com', 'x-forwarded-proto': 'https' }
    expect(originOf(req(headers), '')).toBe('https://site.com')
    expect(originOf(req(headers), '', true)).toBe('https://evil.com')
  })

  it('geçersiz başlık değerlerini kullanmaz', () => {
    expect(originOf(req({ host: 'site.com"><script>', 'x-forwarded-proto': 'javascript' }), '')).toBe('http://localhost')
    expect(originOf(req({ host: 'localhost:5173' }), '')).toBe('http://localhost:5173')
    expect(originOf(req({ host: '[::1]:3000' }), '')).toBe('http://[::1]:3000')
  })
})
