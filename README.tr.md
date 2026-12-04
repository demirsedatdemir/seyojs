# SeyoJs

[English](README.md) · Türkçe

SEO için yapılmış React çerçevesi. Her sayfa sunucuda hazır HTML olarak üretilir; arama motoru için gereken
her şey (başlık, açıklama, canonical, yapılandırılmış veri, durum kodu, sitemap, ürün akışı) çerçevenin
parçasıdır ve yayına çıkmadan önce bir denetçi tarafından sınanır.

React 19 · Vite 8 · react-router 8 · Node.js 22+

## Neler var

- **Sunucuda çizim + devralma (SSR + hydration)**: içerik HTML'in içinde gelir, sayfa sonra etkileşimli olur.
- **Veri yükleyici**: veri, sayfa çizilmeden önce sunucuda arka uçtan çekilir; sayfa geçişlerinde yalnızca veri istenir.
- **Sayfa başına SEO işlevi**: başlık, açıklama, canonical, Open Graph, JSON-LD, hreflang, 404/410, 301.
- **`seyo check`**: derlenmiş siteyi gezip Google'ın kurallarına göre denetler; hata varsa yayın hattını durdurur.
- **Sitemap**: `lastmod`, görseller, 25.000 adresi aşınca kendiliğinden dizin. **robots.txt**.
- **Google Merchant ürün akışı** ve **IndexNow** bildirimi.
- **Sayfa önbelleği**: bellekte, süreli; süre dolunca eskisini verip arkada yeniler; ETag/304; temizleme ucu.
- **Hız**: sayfa başına kod bölme, yalnızca gereken dosyaların ön yüklenmesi, yazı tipi ön yükleme, brotli/gzip,
  bağlantı ön yükleme, `Link` başlığı (CDN'de 103 Early Hints).
- **Ölçüm**: gerçek kullanıcı Core Web Vitals (75. yüzdelik) ve arama motoru botlarının tarama kaydı.
- **Test ortamı koruması**: tek ayarla bütün site `noindex`.

## Başlangıç

```bash
mkdir sitem && cd sitem
npx github:demirsedatdemir/seyojs init
npm install
npm run dev        # http://localhost:5173
```

Var olan bir projeye eklemek için: `npm install github:demirsedatdemir/seyojs`, ardından `npx seyo init`
(var olan dosyalara dokunmaz, yalnızca eksikleri oluşturur).

```bash
npm run build      # tür denetimi + derleme
npm start          # yayın sunucusu, http://localhost:3000
npm run seo        # derle + SEO denetimi
```

## En kısa örnek

```tsx
// src/app.tsx
import { createPages, defineApp, seo } from 'seyojs'
import Layout from './components/Layout'
import Home from './pages/Home'

const page = createPages(import.meta.glob(['./pages/*.tsx', '!./pages/Home.tsx']))

export default defineApp({
  site: { name: 'Sitem', title: 'Sitem — tanıtım', description: '…', lang: 'tr', locale: 'tr_TR', themeColor: '#fff' },
  shell: ({ children }) => <>{children}</>,
  routes: [
    {
      element: <Layout />,
      children: [
        { index: true, element: <Home />, ...seo(() => ({})) },
        // `load` sayfa çizilmeden önce sunucuda çalışır; sayfa useData() ile, SEO işlevi `data` ile okur
        { path: 'urun/:slug', ...page('pages/Product', { load: ({ params }) => api.product(params.slug), seo: ({ data }) => ({ title: data.title }) }) },
        { path: '*', ...page('pages/NotFound', { seo: () => ({ title: 'Bulunamadı', status: 404, noindex: true }) }) },
      ],
    },
  ],
  sitemap: () => [{ path: '/' }],
  disallow: ['/__seyo/'],
})
```

## Belgeler

| | |
|---|---|
| [Kurallar ve iş akışı](skills/seyojs/SKILL.md) | Proje yapısı, sayfa ekleme, uyulması gereken kurallar, bilinen sınırlar |
| [API başvurusu](skills/seyojs/reference.md) | `defineApp`, `Seo` alanları, ayarlar, sunucu adresleri, denetçi kuralları |
| [Tarifler](skills/seyojs/recipes.md) | 404/410/301, sayfalama ve filtreler, yapılandırılmış veri, görseller, önbellek |

## Yapay zekâ ile kullanım

Belgeler aynı zamanda bir **Claude becerisidir** (`skills/seyojs/`). `seyo init` bunu projenin
`.claude/skills/seyojs` klasörüne kurar; Claude Code o projede SeyoJs'in kurallarını kendiliğinden bilir.

- Var olan projeye kurmak ya da güncellemek: `npx seyo skill`
- Bütün projelerinizde geçerli olması için: `cp -R node_modules/seyojs/skills/seyojs ~/.claude/skills/`
- Diğer yardımcılar için: [AGENTS.md](AGENTS.md) ve [llms.txt](llms.txt)

## Bilinen sınırlar

- **Veri yazma (form, sepet güncelleme) için hazır bir yol yok:** arka uç tarayıcıdan çağrılır, ardından veriyi tazelemek için yeniden yönlenilir.
- Önbellek, hız ölçümleri ve tarama kaydı tek sürecin belleğindedir.
- Akış (streaming) çizim, sunucu bileşenleri ve orta katman yoktur.

## Geliştirme

```bash
npm install
npm run check      # tür denetimi + testler
```

`runtime/` tarayıcıda ve sunucuda çalışan kod (TypeScript; Vite derler), `lib/` sunucu ve komut satırı
(düz Node.js), `template/` başlangıç projesi, `skills/` belgeler.

## Lisans

[MIT](LICENSE)
