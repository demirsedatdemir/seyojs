# SeyoJs tarifleri

## Arka uçtan veri: ürün sayfası

```ts
// src/api.ts — yalnızca yükleyicilerden çağrılır
const API = process.env.API_URL
export async function product(slug: string | undefined): Promise<Product | null> {
  const response = await fetch(`${API}/products/${encodeURIComponent(slug ?? '')}`)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`API ${response.status}`)        // sayfa 500 döner
  const p = await response.json()
  return { id: p.id, slug: p.slug, title: p.title, price: p.price }   // yalnızca sayfanın gösterdiği alanlar
}
```

```tsx
// src/app.tsx
{ path: 'urun/:slug', ...page('pages/Product', { load: ({ params }) => api.product(params.slug), seo: productSeo, keyBy: 'slug' }) }
```

Sunucuda sayfalama: `load: ({ url }) => api.products({ page: Number(url.searchParams.get('sayfa')) || 1 })`.
Sitemap'i arka uçtan almak: `sitemap: async () => (await api.allSlugs()).map((s) => ({ path: `/urun/${s.slug}`, lastmod: s.updatedAt }))`.

## Daha fazla yükle / sonsuz kaydırma

Sunucu işlevi (server action) yoktur; sonraki sayfa, aynı rotanın yükleyicisinden `fetchData` ile istenir:

```tsx
// src/app.tsx — yükleyici imleci adresten okur; imleçli adres dizine girmez
{ path: 'filmler', ...page('pages/Movies', { key: 'movies', load: ({ url }) => api.movies(url.searchParams.get('cursor') ?? ''),
    seo: ({ url }) => ({ title: 'Filmler', noindex: url.searchParams.has('cursor') }) }) }

// src/pages/Movies.tsx
const first = useData<MoviesData>()
const [items, setItems] = useState(first.items)
const [next, setNext] = useState(first.nextCursor)
const more = async () => {
  const data = (await fetchData(`/filmler?cursor=${encodeURIComponent(next)}`)).movies as MoviesData
  setItems((prev) => [...prev, ...data.items]); setNext(data.nextCursor)
}
```

Arama motorları kaydırmaz: listenin tamamına ulaşılması gerekiyorsa ayrıca gerçek sayfalama bağlantıları
(`?sayfa=2`) ver. Yalnızca sonsuz kaydırmayla açılan içerik dizine girmez.

## Sekmeler: geçişte sayfa yerinde kalsın

Yol değişince SeyoJs sayfayı en üste kaydırır. Aynı görünümün içindeki geçişlerde (iç içe rotalı sekmeler):

```tsx
<Link to={`/film/${slug}/oyuncular`} state={{ scroll: false }} replace>Oyuncular</Link>
```

## Veri kaynağını tarayıcı paketinden çıkarmak

Yükleyiciler `src/app.tsx` içinde tanımlandığı için, `api.ts` doğrudan içe aktarılırsa (ve içindeki her şey:
örnek veri, sorgu kodu) tarayıcı paketine girer. Yalnızca sunucu derlemesinde yüklemek için:

```ts
// src/app.tsx — import.meta.env.SSR tarayıcı derlemesinde false olur; içe aktarma paketten silinir
const api = (): Promise<typeof import('./api')> =>
  import.meta.env.SSR ? import('./api') : Promise.reject(new Error('Veri kaynağı yalnızca sunucuda çalışır'))

{ path: 'urun/:slug', ...page('pages/Product', { load: async ({ params }) => (await api()).product(params.slug), seo: productSeo }) }
sitemap: async () => (await api()).sitemap(),
```

Sayfalar ve `seo.ts`, `api.ts`'ten yalnızca tür alır (`import type { ProductData } from '../api'`); ortak sabit ve
saf yardımcılar veri içermeyen ayrı bir dosyada durur. Koşulsuz `() => import('./api')` yazma: tarayıcı için de
bir paket üretir ve ortak kodun küçük paketlere bölünmesine yol açar.

## Bulunamayan, taşınan ve kaldırılan içerik

Aşağıdaki `item`, veri yükleyiciden (`ctx.data`) ya da modüldeki veriden gelir.

```ts
if (!item) return { title: 'Bulunamadı', status: 404, noindex: true }
if (item.removed) return { title: 'Yayından kaldırıldı', status: 410, noindex: true }   // dizinden düşer
if (params.slug !== item.slug) return { redirect: `/urun/${item.slug}` }                // eski adres → 301
```

Satılan/tükenen ama sayfası açık kalacak ürün: 200 döner, başlığa durum eklenir,
`offers.availability` `https://schema.org/SoldOut` (ya da `OutOfStock`) olur; sitemap'te kalır, ürün akışından çıkar.

## Liste sayfası: sayfalama ve filtreler

Kuralları tek bir işlevde topla (ör. `src/listing.ts → queryListing({ params })`) ve hem sayfa bileşeni hem
SEO işlevi aynı sonucu oradan alsın; ikisi ayrışmasın.

```ts
export const listingSeo = ({ url }: SeoContext): Seo => {
  const view = queryListing(url.searchParams)
  if (url.searchParams.get('sayfa') === '1') return { redirect: url.pathname }        // tek adres
  if (view.invalidPage) return { title: 'Sayfa bulunamadı', status: 404, noindex: true }
  if (view.filtered) return { title: 'Ürünler', noindex: true, status: view.items.length ? 200 : 404 }
  return {
    title: view.page > 1 ? `Ürünler — Sayfa ${view.page}` : 'Ürünler',
    canonical: view.page > 1 ? `${url.pathname}?sayfa=${view.page}` : url.pathname,
  }
}
```

Sayfa numaraları `<Link to="?sayfa=2">` ile gerçek bağlantı olmalı. Dizine girmesi istenen filtre birleşimi
(ör. kategori + dönem) sorgu parametresi değil, **yol** olmalı (`/kategori/saat/osmanli`) ve sitemap'e girmeli.

## Yapılandırılmış veri

```ts
const breadcrumb = (abs, items) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: [{ name: 'Ana Sayfa', path: '/' }, ...items].map((it, i) => ({ '@type': 'ListItem', position: i + 1, name: it.name, item: abs(it.path) })),
})
```

Ürün (Google "merchant listing"): zorunlu `name`, `image`, `offers.price`, `offers.priceCurrency`; önerilen
`offers.availability`, `offers.shippingDetails`, `offers.hasMerchantReturnPolicy` (`applicableCountry`,
`returnPolicyCategory`, `merchantReturnDays`). Adresler `abs()` ile tam yazılır. Sayfada görünmeyen bilgi yazılmaz.

## Tarayıcıya özgü durum (sepet, tema, giriş)

```tsx
const [cart, setCart] = useState<Item[]>([])        // ilk çizim sunucuyla aynı: boş
const restored = useRef(false)
useEffect(() => { setCart(JSON.parse(localStorage.getItem('cart') ?? '[]')) }, [])
useEffect(() => {
  if (!restored.current) { restored.current = true; return }   // ilk etkide depoyu ezme
  localStorage.setItem('cart', JSON.stringify(cart))
}, [cart])
```

## Ağır bileşeni ilk kullanımda indirmek (Suspense'siz)

```tsx
const [Panel, setPanel] = useState<ComponentType<Props> | null>(null)
const load = () => void import('./Panel').then((m) => setPanel(() => m.default))
<button onPointerEnter={load} onFocus={load} onClick={() => { load(); setOpen(true) }}>Aç</button>
{Panel && <Panel open={open} />}
```

## Yalnızca bir bölümde gereken stil (ör. yönetim paneli)

Stili o bölümün bileşeninden içe aktar (`import './panel.css'`); SeyoJs dosyayı yalnızca o sayfalarda bağlar.
Bölüme özgü sıfırlama gerekiyorsa SEO işlevinde `htmlClass: 'panel'` verip stilleri `html.panel …` altında yaz.

## Yazı tipleri

CSS'te `@font-face { src: url('./fonts/a.woff2') }`, `app.site.preloadFonts: ['src/fonts/a.woff2']`.
`font-display: swap` kullan; dosyaları sitede geçen karakterlere göre küçült.

Asıl dosya inene dek metin yedek yazı tipiyle çizilir; ölçüleri farklıysa değişim anında satırlar kayar (CLS).
Yedeği asıl yazı tipinin ölçülerine eşle ve ailede asıl yazı tipinin hemen ardına yaz:

```css
@font-face {
  font-family: 'Marka Yedek';
  src: local('Arial');          /* serif için local('Georgia') */
  size-adjust: 102%;            /* aynı metnin genişliği: asıl ÷ yedek */
  ascent-override: 97%;         /* asıl yazı tipinin yüksekliği ÷ size-adjust */
  descent-override: 30%;
  line-gap-override: 0%;
}
body { font-family: 'Marka', 'Marka Yedek', system-ui, sans-serif; }
```

Değerleri ölçerek bul (tahmin etme): tarayıcıda `canvas.measureText` ile aynı Türkçe metni iki yazı tipinde ölç;
`width` oranı `size-adjust`, `fontBoundingBoxAscent/Descent ÷ size-adjust` diğer ikisidir. Yedek dosya cihazda
yoksa (ör. Android'de Arial) kural boşa düşer, zararı olmaz.

## Sıkı içerik güvenlik politikası (CSP)

SeyoJs'in ürettiği HTML'de çalıştırılan satır içi betik yoktur (sayfa verisi ve JSON-LD veri bloğudur),
bu yüzden `'unsafe-inline'` gerekmez:

```js
// seyo.config.js
headers: {
  'content-security-policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; require-trusted-types-for 'script'; trusted-types seyojs",
}
```

- `trusted-types seyojs`: sayfa geçişinde JSON-LD'yi yazan politikanın adı. Kendi kodun `innerHTML` ya da
  `dangerouslySetInnerHTML` kullanıyorsa (ör. SVG ikonu gömen bileşen) sayfa geçişinde hata verir: değeri kendi
  politikandan geçir (`__html: politika.createHTML(svg)`) ve adını listeye ekle; yoksa bu iki yönergeyi yazma.
- `inlineCss` açıksa stiller HTML'e gömülür: `style-src` için `'unsafe-inline'` gerekir ya da `inlineCss: 0` bırak.
  React'in `style={{…}}` özelliği CSSOM ile yazılır; `style-src 'self'` altında tarayıcıda çalışır, ancak sunucu
  HTML'indeki `style="…"` özellikleri engellenir: böyle bileşenler varsa `style-src-attr 'unsafe-inline'` ekle.
- Dış kaynak (görsel CDN'i, ölçüm betiği, yazı tipi) kullanıyorsan ilgili yönergeye alan adını ekle.
- Politika yalnızca yayın sunucusunda (`seyo start`) denenir: geliştirme sunucusu (Vite) satır içi betik kullanır.
  Önce `content-security-policy-report-only` ile yayınlayıp konsolu izle.

## Görseller

```tsx
<picture>
  <source type="image/avif" srcSet="/img/a-360.avif 360w, /img/a-720.avif 720w" sizes="(max-width: 640px) 46vw, 240px" />
  <img src="/img/a-720.webp" srcSet="/img/a-360.webp 360w, /img/a-720.webp 720w" sizes="(max-width: 640px) 46vw, 240px"
       alt="Ürünün adı" width={720} height={720} loading="lazy" decoding="async" />
</picture>
```

İlk ekrandaki (LCP) görselde `loading="eager"` ve `fetchPriority="high"`; en çok bir iki görsele.
Dosya adı içeriği anlatsın (`gumus-cep-saati-8-720.avif`). `sizes` gerçek görünen genişliği söylemeli.

## Arka uçtan önbellek temizleme

İçerik değişince arka uç şunu çağırır; sayfa hemen yenilenir ve IndexNow ile bildirilir:

```bash
curl -X POST https://site/__seyo/purge -H "Authorization: Bearer $SEYO_PURGE_TOKEN" -d '{"paths":["/urun/x","/urunler"]}'
```

## Yayına çıkış listesi

1. `seyo.config.js → siteUrl` dolu; test ortamında `SEYO_NOINDEX=1`, yayında kapalı.
2. `.env` içinde `SEYO_PURGE_TOKEN` tanımlı.
3. `bun run seo` hatasız; yayın sürümünde mobil Lighthouse ölçüldü.
4. Search Console'a `/sitemap.xml`, varsa Merchant Center'a akış adresi eklendi.
5. Sunucu `NODE_ENV=production` ile `seyo start` çalıştırıyor; önünde sıkıştırma/HTTP2 yapan bir CDN ya da vekil var.
