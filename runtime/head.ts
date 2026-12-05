// SeyoJs — sayfa başlığı ve SEO etiketleri.
// Aynı liste sunucuda HTML'e yazılır, tarayıcıda sayfa değişince <head> içine uygulanır.

export interface Seo {
  /** Sayfanın adı; site adı sonuna kendiliğinden eklenir */
  title?: string
  description?: string
  /** Paylaşım görseli (yol ya da tam adres) */
  image?: string
  /** Asıl adres (yol). Verilmezse sayfanın kendi yolu; sorgu parametreleri atılır */
  canonical?: string
  /** Arama motorları dizine eklemesin */
  noindex?: boolean
  /** Open Graph türü (og:type). Verilmezse 'website' */
  type?: 'website' | 'product' | 'article' | 'profile' | 'video.movie' | 'video.episode' | 'book' | 'music.song'
  /** schema.org yapılandırılmış verisi */
  jsonLd?: object[]
  /** HTTP durum kodu (ör. bulunamayan ürün için 404) */
  status?: number
  /** Kalıcı yönlendirme (301) yapılacak yol */
  redirect?: string
  /** Paylaşım görselinin boyutu ve alt metni: platformlar görseli indirmeden yer ayırabilir */
  imageWidth?: number
  imageHeight?: number
  imageAlt?: string
  /**
   * Sayfanın diğer dil sürümleri: dil kodu → adres (ör. { tr: '/urun/x', en: '/en/product/x' }).
   * Her sürüm kendisini ve diğerlerini listelemelidir; hiçbir dile uymayanlar için 'x-default' eklenebilir.
   */
  alternates?: Record<string, string>
  /**
   * Hazır sayfa sunucuda önbelleğe alınsın mı? Verilmezse dizine giren sayfalar alınır,
   * kişiye özel (noindex) sayfalar alınmaz.
   */
  cache?: boolean
  /** <html> öğesine eklenecek sınıf */
  htmlClass?: string
}

export interface SeoContext<T = unknown> {
  params: Record<string, string | undefined>
  url: URL
  /** Bu rotanın veri yükleyicisinin (`load`) döndürdüğü veri; yükleyici yoksa undefined */
  data: T
  /** Yolu tam adrese çevirir: abs('/urunler') → https://site.com/urunler */
  abs: (path: string) => string
}

export interface Site {
  name: string
  /** Sayfa adı verilmeyen yerlerde (ana sayfa) kullanılan tam başlık */
  title: string
  description: string
  lang: string
  /** Open Graph dili, ör. tr_TR */
  locale: string
  themeColor: string
  /** Kendi görseli olmayan sayfalarda kullanılacak paylaşım görseli */
  image?: string
  /** Favicon adresi (data: adresi olabilir) */
  icon?: string
  /**
   * Sayfayla birlikte önceden yüklenecek yazı tipi dosyaları (proje köküne göre yol).
   * Yüklenmezse metin önce yedek yazı tipiyle görünür, sonra değişir.
   */
  preloadFonts?: string[]
}

export type Tag = { tag: 'meta' | 'link' | 'script'; attrs: Record<string, string>; text?: string }

export const absolute = (origin: string, path: string) => (/^https?:\/\//.test(path) ? path : origin + path)

export function headOf(site: Site, seo: Seo, url: URL, origin: string): { title: string; tags: Tag[] } {
  const title = seo.title ? `${seo.title} — ${site.name}` : site.title
  const description = seo.description ?? site.description
  const canonical = absolute(origin, seo.canonical ?? url.pathname)
  const picture = seo.image ?? site.image
  const image = picture && absolute(origin, picture)
  const meta = (name: string, content: string): Tag => ({ tag: 'meta', attrs: { name, content } })
  const og = (property: string, content: string): Tag => ({ tag: 'meta', attrs: { property, content } })

  const tags: Tag[] = [meta('description', description)]
  if (seo.noindex) tags.push(meta('robots', 'noindex, follow'))
  else tags.push({ tag: 'link', attrs: { rel: 'canonical', href: canonical } })

  tags.push(
    og('og:site_name', site.name),
    og('og:locale', site.locale),
    og('og:type', seo.type ?? 'website'),
    og('og:title', seo.title ?? site.title),
    og('og:description', description),
    og('og:url', canonical),
  )
  if (image) {
    tags.push(og('og:image', image))
    if (seo.image && seo.imageWidth && seo.imageHeight) tags.push(og('og:image:width', String(seo.imageWidth)), og('og:image:height', String(seo.imageHeight)))
    if (seo.image && seo.imageAlt) tags.push(og('og:image:alt', seo.imageAlt))
  }
  // Dil sürümleri (hreflang): yalnızca dizine giren sayfada, tam adresle
  if (!seo.noindex) {
    for (const [lang, href] of Object.entries(seo.alternates ?? {})) tags.push({ tag: 'link', attrs: { rel: 'alternate', hreflang: lang, href: absolute(origin, href) } })
  }
  tags.push(meta('twitter:card', image ? 'summary_large_image' : 'summary'))

  for (const data of seo.jsonLd ?? []) {
    // "<" kaçışı: veri içindeki </script> sayfayı bozamasın
    tags.push({ tag: 'script', attrs: { type: 'application/ld+json' }, text: JSON.stringify(data).replace(/</g, '\\u003c') })
  }
  return { title, tags }
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Sunucu: etiketleri HTML metnine çevirir */
export function headToHtml({ title, tags }: { title: string; tags: Tag[] }) {
  const out = [`<title>${escapeHtml(title)}</title>`]
  for (const { tag, attrs, text } of tags) {
    const a = Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${escapeHtml(v)}"`)
      .join('')
    out.push(tag === 'script' ? `<script data-seyo${a}>${text ?? ''}</script>` : `<${tag} data-seyo${a}>`)
  }
  return out.join('\n    ')
}

interface TrustedTypes {
  createPolicy(name: string, rules: { createScript: (text: string) => string }): { createScript(text: string): string }
}
let scriptPolicy: { createScript(text: string): string } | null | undefined

/**
 * Trusted Types zorunluysa (CSP: require-trusted-types-for 'script') <script> öğesine düz metin yazılamaz.
 * Buraya yazılan tek metin SeyoJs'in ürettiği JSON-LD'dir (çalıştırılmayan veri bloğu, "<" kaçışlı);
 * "seyojs" adlı politika onu olduğu gibi geçirir. CSP'de politika adına izin verilmelidir: trusted-types seyojs
 */
function scriptText(text: string): string {
  if (scriptPolicy === undefined) {
    const trustedTypes = (globalThis as { trustedTypes?: TrustedTypes }).trustedTypes
    try {
      scriptPolicy = trustedTypes ? trustedTypes.createPolicy('seyojs', { createScript: (value) => value }) : null
    } catch {
      scriptPolicy = null // politika adına izin verilmemiş: düz metinle denenir
    }
  }
  return scriptPolicy ? scriptPolicy.createScript(text) : text
}

/** Tarayıcı: sayfa değişince eski etiketleri kaldırıp yenilerini yazar */
export function applyHead({ title, tags }: { title: string; tags: Tag[] }) {
  document.title = title
  document.head.querySelectorAll('[data-seyo]').forEach((el) => el.remove())
  for (const { tag, attrs, text } of tags) {
    const el = document.createElement(tag)
    el.setAttribute('data-seyo', '')
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v)
    if (text) el.textContent = tag === 'script' ? scriptText(text) : text
    document.head.append(el)
  }
}
