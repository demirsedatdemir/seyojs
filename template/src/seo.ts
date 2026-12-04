// Sayfaların SEO tanımları: başlık, açıklama, yapılandırılmış veri, durum kodu.
// Her işlev sunucuda (ilk HTML) ve tarayıcıda (sayfa geçişi) aynı sonucu verir.
import type { Seo, SeoContext } from 'seyojs'
import type { Note } from './api'

export const homeSeo = ({ abs }: SeoContext): Seo => ({
  // Başlık verilmezse sitenin tam başlığı (site.title) kullanılır
  jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Sitem', url: abs('/') }],
})

export const aboutSeo = (): Seo => ({
  title: 'Hakkında',
  description: 'Bu sitenin kim tarafından, ne için yapıldığını anlatan sayfa.',
})

/** `data`, rotanın veri yükleyicisinden gelir: başlık, açıklama ve durum kodu veriye göre yazılabilir */
export const notesSeo = ({ data }: SeoContext<Note[]>): Seo => ({
  title: 'Notlar',
  description: `Sunucuda yüklenen ${data.length} nottan oluşan örnek liste sayfası.`,
})

export const notFoundSeo = (): Seo => ({ title: 'Sayfa bulunamadı', status: 404, noindex: true })

/** sitemap.xml: yalnızca dizine giren, asıl (canonical) adresler. lastmod yalnızca gerçek tarih biliniyorsa yazılır */
export const sitemap = () => [{ path: '/' }, { path: '/hakkinda' }, { path: '/notlar' }]
