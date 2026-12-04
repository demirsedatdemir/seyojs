import { describe, expect, it } from 'vitest'
import { headOf, headToHtml, type Site } from '../runtime/head'

const site: Site = { name: 'Site', title: 'Site — Slogan', description: 'Genel açıklama', lang: 'tr', locale: 'tr_TR', themeColor: '#fff' }
const origin = 'https://site.com'
const at = (path: string) => new URL(path, origin)

describe('headOf', () => {
  it('sayfa adı yoksa sitenin tam başlığını kullanır', () => {
    expect(headOf(site, {}, at('/'), origin).title).toBe('Site — Slogan')
    expect(headOf(site, { title: 'Ürünler' }, at('/urunler'), origin).title).toBe('Ürünler — Site')
  })

  it('asıl adres sorgu parametrelerini içermez', () => {
    const { tags } = headOf(site, {}, at('/urunler?sirala=artan'), origin)
    expect(tags.find((t) => t.attrs.rel === 'canonical')?.attrs.href).toBe('https://site.com/urunler')
  })

  it('noindex sayfada canonical yerine robots etiketi yazar', () => {
    const { tags } = headOf(site, { noindex: true }, at('/sepet'), origin)
    expect(tags.some((t) => t.attrs.rel === 'canonical')).toBe(false)
    expect(tags.find((t) => t.attrs.name === 'robots')?.attrs.content).toBe('noindex, follow')
  })

  it('paylaşım görselini tam adrese çevirir', () => {
    const { tags } = headOf(site, { image: '/a.webp' }, at('/'), origin)
    expect(tags.find((t) => t.attrs.property === 'og:image')?.attrs.content).toBe('https://site.com/a.webp')
  })
})

describe('headToHtml', () => {
  it('başlıktaki ve yapılandırılmış verideki HTML karakterlerini zararsız kılar', () => {
    const html = headToHtml(headOf(site, { title: '<b>"x"', jsonLd: [{ name: '</script><script>alert(1)' }] }, at('/'), origin))
    expect(html).toContain('<title>&lt;b&gt;&quot;x&quot; — Site</title>')
    expect(html).not.toContain('</script><script>alert')
  })
})

describe('paylaşım görseli ve dil sürümleri', () => {
  const html = (seo: Parameters<typeof headOf>[1]) => headToHtml(headOf(site, seo, at('/a'), origin))

  it('görselin boyutunu ve alt metnini yazar', () => {
    const out = html({ image: '/a.jpg', imageWidth: 1200, imageHeight: 630, imageAlt: 'Saat' })
    expect(out).toContain('property="og:image:width" content="1200"')
    expect(out).toContain('property="og:image:height" content="630"')
    expect(out).toContain('property="og:image:alt" content="Saat"')
  })

  it('dil sürümlerini tam adresle yazar; noindex sayfada yazmaz', () => {
    const alternates = { tr: '/a', en: '/en/a', 'x-default': '/a' }
    const out = html({ alternates })
    expect(out).toContain('rel="alternate" hreflang="tr" href="https://site.com/a"')
    expect(out).toContain('rel="alternate" hreflang="en" href="https://site.com/en/a"')
    expect(out).toContain('hreflang="x-default"')
    expect(html({ alternates, noindex: true })).not.toContain('hreflang')
  })
})
