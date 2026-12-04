// SeyoJs — IndexNow: değişen adresleri arama motorlarına anında bildirir (Bing, Yandex, Naver, Seznam…).
// Google IndexNow kullanmaz; o, sitemap'teki <lastmod> tarihine bakar.
// Protokol: https://www.indexnow.org/documentation

const ENDPOINT = 'https://api.indexnow.org/indexnow'
/** Tek istekte gönderilebilecek en çok adres */
const BATCH = 10000

export const validIndexNowKey = (key) => typeof key === 'string' && /^[A-Za-z0-9-]{8,128}$/.test(key)

/**
 * @param {{ siteUrl: string, key: string, urls: string[], fetch?: typeof fetch }} options
 *   `urls` tam adres ya da yol olabilir; site dışındaki adresler gönderilmez.
 * @returns {Promise<{ submitted: number, ok: boolean, status?: number }>}
 */
export async function submitIndexNow({ siteUrl, key, urls, fetch = globalThis.fetch }) {
  if (!siteUrl) throw new Error('IndexNow için yayın adresi gerekli (seyo.config.js → siteUrl)')
  if (!validIndexNowKey(key)) throw new Error('IndexNow anahtarı 8–128 karakter olmalı; yalnızca harf, rakam ve tire içerebilir')
  const site = new URL(siteUrl)
  const list = [...new Set(urls.map((u) => new URL(u, site)).filter((u) => u.host === site.host).map((u) => u.href))]
  let status
  for (let i = 0; i < list.length; i += BATCH) {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: site.host, key, keyLocation: `${site.origin}/${key}.txt`, urlList: list.slice(i, i + BATCH) }),
    })
    status = response.status
    // 200: alındı, 202: alındı, anahtar doğrulanacak
    if (status !== 200 && status !== 202) return { submitted: i, ok: false, status }
  }
  return { submitted: list.length, ok: true, status }
}
