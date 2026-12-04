import { describe, expect, it, vi } from 'vitest'
import { submitIndexNow, validIndexNowKey } from '../lib/indexnow.js'

describe('IndexNow', () => {
  const key = 'abcd1234efgh5678'

  it('anahtar biçimini denetler', () => {
    expect(validIndexNowKey(key)).toBe(true)
    expect(validIndexNowKey('kisa')).toBe(false)
    expect(validIndexNowKey('boşluk var 12345')).toBe(false)
  })

  it('yolları tam adrese çevirir, tekrarları ve site dışı adresleri atar', async () => {
    const fetch = vi.fn(async () => ({ status: 200 }))
    const result = await submitIndexNow({ siteUrl: 'https://site.com', key, urls: ['/urun/a-1', '/urun/a-1', 'https://baska.com/x', 'https://site.com/b'], fetch })
    expect(result).toEqual({ submitted: 2, ok: true, status: 200 })
    const [endpoint, request] = fetch.mock.calls[0]
    expect(endpoint).toBe('https://api.indexnow.org/indexnow')
    expect(JSON.parse(request.body)).toEqual({ host: 'site.com', key, keyLocation: `https://site.com/${key}.txt`, urlList: ['https://site.com/urun/a-1', 'https://site.com/b'] })
  })

  it('reddedilen isteği bildirir; adres ya da anahtar yoksa hata verir', async () => {
    expect(await submitIndexNow({ siteUrl: 'https://site.com', key, urls: ['/a'], fetch: async () => ({ status: 403 }) })).toMatchObject({ ok: false, status: 403 })
    await expect(submitIndexNow({ siteUrl: '', key, urls: ['/a'] })).rejects.toThrow()
    await expect(submitIndexNow({ siteUrl: 'https://site.com', key: 'x', urls: ['/a'] })).rejects.toThrow()
  })
})
