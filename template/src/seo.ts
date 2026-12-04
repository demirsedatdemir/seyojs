// Sayfaların SEO tanımları: başlık, açıklama, yapılandırılmış veri, durum kodu.
// Her işlev sunucuda (ilk HTML) ve tarayıcıda (sayfa geçişi) aynı sonucu verir.
import type { Seo, SeoContext } from 'seyojs'

export const homeSeo = ({ abs }: SeoContext): Seo => ({
  // Başlık verilmezse sitenin tam başlığı (site.title) kullanılır
  jsonLd: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Sitem', url: abs('/') }],
})

export const aboutSeo = (): Seo => ({
  title: 'Hakkında',
  description: 'Bu sitenin kim tarafından, ne için yapıldığını anlatan sayfa.',
})

export const notFoundSeo = (): Seo => ({ title: 'Sayfa bulunamadı', status: 404, noindex: true })

/** sitemap.xml: yalnızca dizine giren, asıl (canonical) adresler. lastmod yalnızca gerçek tarih biliniyorsa yazılır */
export const sitemap = () => [{ path: '/' }, { path: '/hakkinda' }]
