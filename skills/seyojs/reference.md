# SeyoJs API başvurusu

## İçe aktarma yolları

| Yol | İçerik |
|---|---|
| `seyojs` | `defineApp`, `createPages`, `seo`, `useData`, `fetchData`, `merchantFeed`, türler: `App`, `Seo`, `SeoContext`, `Site`, `SitemapEntry`, `Loader`, `LoadContext`, `MerchantItem` |
| `seyojs/client` | `hydrate(app)` |
| `seyojs/server` | `createRenderer(app)` |
| `seyojs/config` | `defineConfig(config)` |
| `seyojs/vite` | `seyo()` Vite eklentisi |

## `defineApp(app: App)`

```ts
interface App {
  site: Site
  routes: RouteObject[]                         // react-router rota nesneleri
  shell: ComponentType<{ children: ReactNode }> // sağlayıcılar, hata sınırı
  sitemap: () => SitemapEntry[] | Promise<SitemapEntry[]>
  sitemapSize?: number                          // dosya başına adres; varsayılan 25.000 (aşılınca dizin olur)
  disallow: string[]                            // robots.txt Disallow satırları
  feeds?: Record<string, (abs: (path: string) => string) => string | Promise<string>>   // '/feeds/google.xml' → XML
}

interface Site {
  name: string          // başlıkların sonuna eklenir: "Sayfa — name"
  title: string         // başlığı olmayan sayfanın (ana sayfa) tam başlığı
  description: string   // açıklaması olmayan sayfanın açıklaması
  lang: string          // <html lang>
  locale: string        // og:locale, ör. tr_TR
  themeColor: string
  image?: string        // kendi görseli olmayan sayfaların paylaşım görseli
  icon?: string         // favicon adresi (data: olabilir)
  preloadFonts?: string[]  // proje köküne göre yol, ör. 'src/fonts/a.woff2' (CSS'ten url() ile kullanılan dosya)
}

interface SitemapEntry {
  path: string
  lastmod?: string      // YYYY-AA-GG ya da tam ISO; yalnızca gerçek tarih
  images?: string[]     // sayfadaki önemli görseller (görsel sitemap'i)
}
```

## `createPages(modules)` ve `seo(fn)`

```ts
const page = createPages(import.meta.glob('./pages/*.tsx'))
page(id: string, options?: { name?: string; keyBy?: string; seo?: (ctx: SeoContext<T>) => Seo; load?: Loader<T>; key?: string })
//  → { element, handle }  (rota nesnesine yayılır)
seo(fn, options?: { load: Loader; key: string })  // kod bölünmeyen, `element` ile verilen rota için → { handle }
```

İç içe rotalarda SEO bilgisi dıştan içe birleştirilir (içteki alan dıştakini ezer).

## Veri yükleyici

```ts
type Loader<T> = (ctx: LoadContext) => T | Promise<T>
interface LoadContext {
  params: Record<string, string | undefined>
  url: URL                                          // sorgu parametreleri: url.searchParams
  abs: (path: string) => string
  headers: Record<string, string | undefined>       // isteğin başlıkları; paylaşılan (önbelleğe giren) istekte boştur
}
useData<T>(key?: string): T
```

| Davranış | Açıklama |
|---|---|
| Nerede çalışır | Yalnızca sunucuda. İlk açılışta sayfa çizilmeden önce; sayfa geçişinde `GET /__seyo/data?path=…` ile |
| Anahtar | `page()` için sayfa kimliği (ör. `pages/Product`), `key` ile değiştirilebilir; `seo()` için `key` zorunlu |
| `useData()` | `page()` bileşeninin içinde anahtarsız: o sayfanın verisi. Başka yerde anahtarla: `useData('layout')` |
| Birden çok yükleyici | Eşleşen bütün rotaların yükleyicileri aynı anda çalışır |
| Sayfa geçişi | Kod ve veri gelene dek eski sayfa ekranda kalır; veri alınamazsa sayfa sunucudan baştan istenir |
| Sorgu değişimi | Yükleyicisi olan rotada `?a=b` değişince veri yeniden istenir; yükleyicisi olmayanda beklenmez |
| Ön yükleme | Bağlantının üstüne gelince kodla birlikte veri de istenir (15 sn saklanır) |
| Önbellek | Sayfalarla aynı kurallar (`cache.ttl`, `noindex`, oturum çerezi); `/__seyo/purge` ikisini birlikte siler |
| Hata | Yükleyici hata fırlatırsa sayfa 500 döner |
| Veri HTML'de | HTML'deki `<script type="application/json" id="__SEYO__">` veri bloğunda açık durur: gizli alan döndürme |
| `fetchData(path)` | Tarayıcıda bir adresin yükleyici çıktısını (anahtar → veri) sayfayı değiştirmeden ister: sonsuz kaydırma |
| Kaydırma | Yol değişince sayfa en üste döner; geri/ileri tuşunda ve yenilemede kalınan yere döner; `<Link state={{ scroll: false }}>` ile yerinde kalır (sekmeler) |

## `Seo`

| Alan | Açıklama |
|---|---|
| `title` | Sayfa adı; ` — site.name` eklenir. Verilmezse `site.title` |
| `description` | Meta açıklama. Verilmezse `site.description` |
| `canonical` | Asıl adres (yol). Verilmezse sayfanın yolu, sorgu parametreleri atılarak |
| `noindex` | `<meta name="robots" content="noindex, follow">`; canonical yazılmaz, sayfa önbelleğe alınmaz |
| `status` | HTTP durum kodu (404, 410…) |
| `redirect` | 301 yapılacak yol; tarayıcıda sayfa geçişinde de uygulanır |
| `image`, `imageWidth`, `imageHeight`, `imageAlt` | Open Graph görseli (yol ya da tam adres) |
| `type` | `'website'` (varsayılan) ya da `'product'` |
| `jsonLd` | schema.org nesneleri dizisi; her biri ayrı `<script type="application/ld+json">` olur |
| `alternates` | Dil sürümleri: `{ tr: '/x', en: '/en/x', 'x-default': '/x' }` → hreflang |
| `cache` | Sunucu önbelleğine alınsın mı? Varsayılan: `!noindex` |
| `htmlClass` | `<html>` öğesine eklenecek sınıf |

`SeoContext`: `{ params, url: URL, abs(path) → tam adres }`.

## `merchantFeed({ title, link, description, items })`

Google Merchant Center biçiminde RSS 2.0 üretir. `MerchantItem`: `id`, `title` (≤150), `description` (≤5000),
`link`, `imageLink`, `additionalImageLinks?`, `availability` (`in_stock | out_of_stock | preorder | backorder`),
`price`, `salePrice?`, `currency` (ISO 4217), `condition` (`new | refurbished | used`), `brand?`,
`identifierExists?` (marka/barkod yoksa `false`), `productType?`, `shipping?: { country, price }`.
İndirimli üründe `price` eski fiyat, `salePrice` geçerli fiyattır.

```ts
feeds: { '/feeds/google.xml': (abs) => merchantFeed({ title: 'Site', link: abs('/'), description: '…', items }) }
```

## `seyo.config.js`

```js
import { defineConfig } from 'seyojs/config'
export default defineConfig({ … })
```

| Ayar | Varsayılan | Ortam değişkeni | Açıklama |
|---|---|---|---|
| `siteUrl` | `''` | `SITE_URL` | Yayın adresi; boşsa isteğin adresi. Yayında mutlaka doldurulur |
| `port` / `devPort` | 3000 / 5173 | `PORT` | |
| `srcDir` | `'src'` | | `app.tsx` ve giriş dosyalarının klasörü |
| `devStyles` | `[]` | | Geliştirmede `<link>` ile bağlanacak stiller, ör. `['/src/site.css']` |
| `cache.ttl` | 60 | `SEYO_CACHE_TTL` | Sayfanın taze sayıldığı saniye; 0 önbelleği kapatır |
| `cache.stale` | 3600 | `SEYO_CACHE_STALE` | Süre dolunca eski sayfanın verilebileceği saniye (arkada yenilenir) |
| `cache.max` | 1000 | `SEYO_CACHE_MAX` | Bellekteki en çok sayfa |
| `sessionCookie` | `'session'` | `SEYO_SESSION_COOKIE` | Bu çerezle gelen istek önbelleğe girmez |
| `vitals.sample` | 1 | `SEYO_VITALS_SAMPLE` | Hız ölçümü gönderen ziyaretçi oranı; 0 kapatır |
| `noindex` | false | `SEYO_NOINDEX=1` | Test ortamı: bütün yanıtlara `X-Robots-Tag: noindex, nofollow` |
| `indexNowKey` | `''` | `SEYO_INDEXNOW_KEY` | 8–128 karakter; `/<anahtar>.txt` adresinden yayımlanır |
| `inlineCss` | 0 | `SEYO_INLINE_CSS` | Bu bayttan küçük stil HTML'e gömülür; ölçmeden açma |
| `headers` | `{}` | yok | Her yanıta eklenen başlıklar. Varsayılanlar: `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `referrer-policy: strict-origin-when-cross-origin`; boş değer (`''`) başlığı kaldırır |
| `trustProxy` | `false` | `SEYO_TRUST_PROXY` | `siteUrl` boşken `X-Forwarded-Host` dikkate alınsın mı. Yayında bunun yerine `siteUrl` verin |
| `handle` | yok | yok | Sitenin kendi uçları: `async (req, res, { url, dev, root }) => boolean`. Sayfalardan önce çağrılır; yanıtı yazıp `true` dönerse istek biter |
| — | — | `SEYO_PURGE_TOKEN` | **Yalnızca `.env`**: yönetim uçlarının anahtarı |

Öncelik: varsayılan ← `seyo.config.js` ← `.env` / `.env.local` ← kabuk ortam değişkeni.

## Sunucunun kendi adresleri

| Adres | Açıklama |
|---|---|
| `/sitemap.xml`, `/sitemap-N.xml` | `app.sitemap()` çıktısı; sınır aşılınca dizin + parçalar |
| `/robots.txt` | `app.disallow` + sitemap adresi |
| `app.feeds` içindeki yollar | XML akışlar |
| `/<indexNowKey>.txt` | IndexNow doğrulama dosyası |
| `GET /__seyo/data?path=/yol` | Bir adresin veri yükleyici çıktısı (JSON); sayfa geçişlerinde tarayıcı ister |
| `POST /__seyo/vitals` | Tarayıcının gönderdiği hız ölçümleri (herkese açık, sıkı denetimli) |
| `POST /__seyo/purge` | `Authorization: Bearer <SEYO_PURGE_TOKEN>`; gövde `{ "paths": ["/urun/x"] }` ya da `{ "all": true }`. Yollar IndexNow ile de bildirilir (`"notify": false` kapatır) |
| `GET /__seyo/stats` | Aynı anahtarla: hız ölçümleri (75. yüzdelik), bot ziyaretleri, botların hata aldığı adresler |

Yanıt başlığı `x-seyo-cache`: `HIT`, `STALE`, `MISS`, `BYPASS`. Sondaki `/` 301 ile kaldırılır.
Önbellek anahtarı yol + sorgudur; `noindex` sayfalar ve oturum çerezli istekler önbelleğe girmez.

## `seyo check` kuralları

**Hata** (komut 1 ile çıkar): `baslik-yok`, `aciklama-yok`, `canonical-yok`, `canonical-goreli`, `canonical-hedef`,
`h1-yok`, `gorsel-alt`, `gorsel-src`, `baglanti-kirik`, `jsonld-gecersiz`, `noindex-engelli`, `robots-engelli`,
`sitemap-yonlenen`, `sitemap-durum`, `sitemap-noindex`, `sitemap-canonical`, `sitemap-tarih`, `soft-404`,
`sunucu-hatasi`, `yol-bos`, `yol-eksik`, `urun-ad`, `urun-gorsel`, `urun-teklif`, `urun-fiyat`, `urun-para-birimi`,
`urun-puan`, `akis-eksik-alan`, `akis-fiyat`, `akis-indirim`, `akis-baglanti`.

**Uyarı**: `baslik-uzun` (>60), `aciklama-kisa` (<50), `aciklama-uzun` (>160), `h1-cok`, `baglanti-metni`,
`baglanti-yonlenen`, `paylasim-gorseli`, `sitemap-eksik`, `yetim-sayfa`, `urun-aciklama`, `urun-stok`,
`urun-kargo`, `urun-iade`, `akis-kimlik`, ayrıca birden çok sayfada aynı başlık/açıklama (`baslik-tekrar`, `aciklama-tekrar`).

En sık görülenlerin çözümü:

| Bulgu | Çözüm |
|---|---|
| `noindex-engelli` | Yolu `disallow` listesinden çıkar; `noindex` yeter |
| `sitemap-eksik` | Sayfayı `sitemap()` listesine ekle ya da dizine girmeyecekse `noindex` ver |
| `yetim-sayfa` | Sayfaya başka bir sayfadan `<Link>` ver |
| `soft-404` | `*` rotasına `status: 404` veren SEO işlevi ekle |
| `baslik-tekrar` | Sayfa numarası, filtre ya da ayırt edici bilgiyi başlığa ekle |
| `paylasim-gorseli` | `site.image` (varsayılan) ya da sayfanın `image` alanını ver |
