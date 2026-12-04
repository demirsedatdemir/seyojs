---
name: seyojs
description: SeyoJs ile site kurma ve geliştirme rehberi (SEO için yapılmış React SSR çerçevesi; paket adı "seyojs", komut "seyo"). Projede seyo.config.js, "seyojs" bağımlılığı ya da src/app.tsx içinde defineApp varsa; kullanıcı SeyoJs / seyo / Seyo'dan söz ediyorsa; SeyoJs projesinde sayfa, rota, SEO etiketi, yapılandırılmış veri (JSON-LD), sitemap, robots, ürün akışı, sayfa önbelleği, yönlendirme, 404/410, hız (PageSpeed) ya da `seyo check` bulgularıyla ilgili bir iş varsa kullan. Use for any work in a SeyoJs project (React SSR framework built for SEO).
---

# SeyoJs

SeyoJs, React 19 + Vite + react-router üzerine kurulu, **SEO için yapılmış** bir sunucuda çizim (SSR) çerçevesidir.
Her sayfa sunucuda hazır HTML olarak üretilir; başlık, açıklama, canonical, yapılandırılmış veri, durum kodu
ve yönlendirme sayfa başına tek bir işlevle tanımlanır. Next.js değildir: dosya tabanlı yönlendirme, sunucu
bileşenleri ya da `getServerSideProps` yoktur.

Ayrıntılı API: [reference.md](reference.md). Sık yapılan işlerin tarifleri: [recipes.md](recipes.md).

## Önce bunu yap

1. `seyo.config.js`, `src/app.tsx` ve `src/seo.ts` dosyalarını oku: sitenin bütün yapısı bu üçündedir.
2. Vitrine (dizine giren sayfalara) dokunan her değişiklikten sonra `npm run seo` çalıştır
   (`seyo build && seyo check`). Hata varsa iş bitmemiştir.
3. Hız ölçümü yalnızca **yayın sürümünde** anlamlıdır (`seyo build && seyo start`). Geliştirme sunucusunu
   (`seyo dev`) Lighthouse ile ölçme: paketlenmemiş kod yüzünden puan hep düşük çıkar.

## Yeni proje

```bash
mkdir sitem && cd sitem
npx github:demirsedatdemir/seyojs init   # şablonu ve bu beceriyi kurar
npm install
npm run dev
```

## Proje yapısı

```
seyo.config.js          Ayarlar (gizli olmayanlar). Gizliler .env içinde
vite.config.ts          plugins: [react(), seyo()]   ← seyo() zorunlu
src/app.tsx             defineApp: site bilgisi, rotalar, sitemap, robots, akışlar
src/seo.ts              Sayfaların SEO işlevleri (öneri; app.tsx içinde de olabilir)
src/entry-client.tsx    hydrate(app) + stil içe aktarımı
src/entry-server.tsx    export default createRenderer(app)
src/pages/*.tsx         Sayfalar (her biri ayrı pakete bölünür)
public/                 Olduğu gibi sunulan dosyalar
```

## Sayfa eklemek

```tsx
// src/app.tsx
const page = createPages(import.meta.glob(['./pages/*.tsx', '!./pages/Home.tsx']))

routes: [{
  element: <Layout />,                                            // içinde <Outlet />
  children: [
    { index: true, element: <Home />, ...seo(homeSeo) },          // ilk pakette gelen sayfa
    { path: 'urun/:slug', ...page('pages/Product', { seo: productSeo, keyBy: 'slug' }) },
    { path: '*', ...page('pages/NotFound', { seo: () => ({ title: 'Bulunamadı', status: 404, noindex: true }) }) },
  ],
}]
```

- `page('pages/Product')` kimliği `src/` klasörüne göre yoldur, uzantısız; dosya `.tsx` olmalı ve glob'a girmelidir.
- `keyBy: 'slug'`: aynı sayfa bileşeni farklı `slug` ile açılınca durumunu (state) sıfırlar.
- Bir dosyadan adlandırılmış bileşen: `page('panel/seller', { name: 'Orders' })`.
- Sayfayı `sitemap()` listesine de ekle (dizine girecekse) ve bir yerden `<Link>` ile bağlantı ver.

## SEO işlevi

```ts
export const productSeo = ({ params, url, abs }: SeoContext): Seo => {
  const product = findProduct(params.slug)
  if (!product) return { title: 'Ürün bulunamadı', status: 404, noindex: true }
  if (params.slug !== product.slug) return { redirect: `/urun/${product.slug}` }   // 301
  return {
    title: product.title,                       // " — Site Adı" kendiliğinden eklenir
    description: product.summary,               // 50–160 karakter, sayfaya özgü
    image: product.shareImage, imageWidth: 1200, imageHeight: 630, imageAlt: product.title,
    type: 'product',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'Product', name: product.title, image: [abs(product.image)], offers: { '@type': 'Offer', price: product.price, priceCurrency: 'TRY', availability: 'https://schema.org/InStock' } }],
  }
}
```

İşlev hem sunucuda (ilk HTML) hem tarayıcıda (sayfa geçişi) çalışır: **saf ve eşzamanlı** olmalı, iki tarafta
aynı sonucu vermeli. `window`, `document`, `localStorage`, tarih/rastgele değer kullanma.

## Uyulması gereken kurallar

1. **Suspense kullanma** (`<Suspense>`, `React.lazy`). Sunucu HTML'i ile tarayıcı uyuşmaz (hydration hatası).
   Sayfa bölme için `createPages`, sonradan inen parça için elle `import()` + state kullan.
2. **Tarayıcıya özgü durum ilk çizimde okunmaz.** `localStorage`, `matchMedia`, `window` değerlerini `useEffect`
   içinde oku; ilk çizim sunucununkiyle aynı olmalı.
3. **Site içi bağlantılar `react-router`'ın `<Link>`'i ile** yazılır (gerçek `<a href>` üretir). `onClick` ile
   yönlendirme ya da `<div>` bağlantı kullanma: arama motoru izleyemez.
4. **Dizine girmemesi gereken sayfa `noindex` alır, `disallow` listesine yazılmaz.** robots.txt ile engellenen
   sayfadaki noindex'i Google göremez. `disallow` yalnızca `/__seyo/` gibi taranması gereksiz yollar içindir.
5. **Sitemap'e yalnızca dizine giren, 200 dönen, asıl (canonical) adresler girer.** `lastmod` yalnızca gerçek
   değişiklik tarihi biliniyorsa yazılır; uydurma.
6. **Olmayan içerik 404 (kalıcı kaldırılan 410) döner**: `status` ver. "Bulunamadı" yazan 200 sayfası üretme.
7. **Filtre, sıralama ve arama adresleri `noindex`**; sayfalama adresleri kendi canonical'ını taşır
   (`canonical: '/liste?sayfa=2'`), 1. sayfaya canonical verilmez.
8. **Her dizine giren sayfada** tek `<h1>`, benzersiz başlık ve açıklama, görsellerde `alt`, `width`, `height`.
9. **Gizli değerler `.env` içinde** (`SEYO_PURGE_TOKEN`); `seyo.config.js` depoya girer, oraya yazma.
10. **Yapılandırılmış veride uydurma bilgi olmaz** (puan, yorum sayısı, stok): Google bunu ihlal sayar.
11. **İlk yüklemeyi ağırlaştırma**: büyük kütüphaneyi (animasyon, grafik, editör) ilk kullanımda `import()` ile
    indir; ilk ekrandaki görsele `fetchPriority="high"`, diğerlerine `loading="lazy"` ver.

## Bilinen sınırlar (kullanıcıya açıkça söyle)

- **İstek başına veri yükleyici (loader) yok.** Sunucu çizimi eşzamanlıdır; sayfa ve SEO işlevleri veriyi
  modüllerden (derleme anında bilinen veri) okur. Arka uçtan istek başına veri çekmek gerekiyorsa bu özellik
  SeyoJs'e eklenmelidir; `useEffect` ile çekilen veri HTML'e girmez ve SEO'ya yaramaz.
- Sayfa önbelleği, hız ölçümleri ve tarama kaydı sunucu belleğindedir (tek süreç; yeniden başlayınca sıfırlanır).
- Akış (streaming) çizim, sunucu bileşenleri ve orta katman (middleware) yoktur.

## Komutlar

| Komut | İş |
|---|---|
| `seyo init` | Bulunulan klasöre başlangıç projesini kurar (var olan dosyaya dokunmaz) |
| `seyo dev` | Geliştirme sunucusu (varsayılan 5173) |
| `seyo build` | Tarayıcı + sunucu paketleri (`dist/`) |
| `seyo start [--port N]` | Yayın sunucusu (varsayılan 3000) |
| `seyo check` | Derlenmiş siteyi gezip SEO denetimi yapar; hata varsa 1 ile çıkar |
| `seyo indexnow [adres…]` | Adresleri (yoksa bütün sitemap'i) IndexNow ile bildirir |
| `seyo skill` | Bu beceriyi projenin `.claude/skills/seyojs` klasörüne kurar/günceller |
