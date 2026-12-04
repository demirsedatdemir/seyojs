// Uygulama tanımı: site bilgisi, sayfalar (rotalar), sitemap. SeyoJs her şeyi buradan okur.
import type { ReactNode } from 'react'
import { createPages, defineApp, seo } from 'seyojs'
import Layout from './components/Layout'
import Home from './pages/Home'
import { listNotes } from './api'
import { aboutSeo, homeSeo, notesSeo, notFoundSeo, sitemap } from './seo'

// Sayfalar ayrı paketlere bölünür ve açıldıklarında iner. Ana sayfa ilk pakette gelir (aşağıda `seo(...)`).
const page = createPages(import.meta.glob(['./pages/*.tsx', '!./pages/Home.tsx']))

/** Bütün sayfaları saran katman: sağlayıcılar (context) ve hata sınırı buraya konur */
function Shell({ children }: { children: ReactNode }) {
  return <>{children}</>
}

export default defineApp({
  site: {
    name: 'Sitem',
    title: 'Sitem — kısa bir tanıtım cümlesi',
    description: 'Sitenin arama sonuçlarında görünecek genel açıklaması.',
    lang: 'tr',
    locale: 'tr_TR',
    themeColor: '#ffffff',
  },

  shell: Shell,

  routes: [
    {
      element: <Layout />,
      children: [
        { index: true, element: <Home />, ...seo(homeSeo) },
        { path: 'hakkinda', ...page('pages/About', { seo: aboutSeo }) },
        // Veri yükleyici (`load`) sayfa çizilmeden önce sunucuda çalışır; sayfa veriyi useData() ile okur
        { path: 'notlar', ...page('pages/Notes', { load: () => listNotes(), seo: notesSeo }) },
        { path: '*', ...page('pages/NotFound', { seo: notFoundSeo }) },
      ],
    },
  ],

  sitemap,

  // robots.txt: yalnızca taranması gereksiz yollar. Dizine girmemesi gereken sayfalar buraya yazılmaz, `noindex` alır.
  disallow: ['/__seyo/'],
})
