// SeyoJs ayarları: varsayılanlar ← seyo.config.js ← ortam değişkenleri (.env dahil).
// Gizli değerler (anahtarlar) seyo.config.js'e değil .env dosyasına yazılır.
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

/**
 * @typedef {object} SeyoConfig
 * @property {string} [srcDir]         Uygulama kodunun klasörü (app.tsx, entry-client.tsx, entry-server.tsx burada durur). Varsayılan: src
 * @property {string[]} [devStyles]    Geliştirmede sayfayla birlikte bağlanacak stil dosyaları (ör. ['/src/site.css']); stilsiz ilk çizimi önler
 * @property {string} [siteUrl]        Yayın adresi (canonical, sitemap). Boşsa isteğin geldiği adres kullanılır
 * @property {number} [port]           Yayın sunucusunun portu
 * @property {number} [devPort]        Geliştirme sunucusunun portu
 * @property {object} [cache]          Sayfa önbelleği
 * @property {number} [cache.ttl]      Sayfanın taze sayıldığı süre, saniye. 0 önbelleği kapatır
 * @property {number} [cache.stale]    Süre dolduktan sonra eski sayfanın verilebileceği süre, saniye
 * @property {number} [cache.max]      Bellekte tutulacak en çok sayfa
 * @property {object} [vitals]         Gerçek kullanıcı hız ölçümü
 * @property {number} [vitals.sample]  Ölçüm gönderen ziyaretçi oranı, 0–1. 0 ölçümü kapatır
 * @property {boolean} [noindex]       Test/önizleme ortamı: bütün yanıtlar noindex ile gönderilir
 * @property {string} [indexNowKey]    IndexNow anahtarı (gizli değildir; /<anahtar>.txt adresinden yayımlanır)
 * @property {number} [inlineCss]      Bu bayttan küçük stil dosyaları HTML'in içine yazılır. 0 (varsayılan) kapatır
 * @property {Record<string, string>} [headers]  Her yanıta eklenen başlıklar. Varsayılan güvenlik başlıklarının (x-content-type-options,
 *   x-frame-options, referrer-policy) üstüne yazılır; boş değer ('') o başlığı kaldırır
 * @property {boolean} [trustProxy]    siteUrl boşken X-Forwarded-Host başlığına güvenilsin mi (yalnızca bu başlığı kendisi yazan bir vekil sunucunun arkasında açın)
 * @property {string} [sessionCookie]  Oturum çerezinin adı; bu çerezle gelen istekler önbelleğe girmez
 * @property {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse, ctx: { url: URL, dev: boolean, root: string }) => unknown} [handle]
 *   Sitenin kendi uçları (dosya yükleme, form, web kancası). Her istekte sayfalardan önce çağrılır; yanıtı
 *   kendisi yazıp `true` dönerse istek bitmiştir, başka bir şey dönerse SeyoJs olağan akışına devam eder
 */

const DEFAULTS = {
  siteUrl: '',
  port: 3000,
  devPort: 5173,
  cache: { ttl: 60, stale: 3600, max: 1000 },
  sessionCookie: 'session',
}

/** Ayar dosyasında yazım kolaylığı ve editör ipuçları için */
export const defineConfig = (/** @type {SeyoConfig} */ config) => config

const number = (value, fallback) => (value === undefined || value === '' || Number.isNaN(Number(value)) ? fallback : Number(value))

export async function loadConfig(root) {
  // .env.local kişisel ayarlar içindir ve .env'in önüne geçer; kabukta verilen değişken ikisinin de önündedir
  for (const name of ['.env.local', '.env']) {
    const file = join(root, name)
    if (existsSync(file)) process.loadEnvFile(file)
  }

  const file = join(root, 'seyo.config.js')
  const user = existsSync(file) ? ((await import(pathToFileURL(file).href)).default ?? {}) : {}
  const env = process.env

  return {
    srcDir: (user.srcDir ?? 'src').replace(/^\.?\/|\/$/g, ''),
    devStyles: user.devStyles ?? [],
    siteUrl: (env.SITE_URL ?? user.siteUrl ?? DEFAULTS.siteUrl).replace(/\/$/, ''),
    port: number(env.PORT, user.port ?? DEFAULTS.port),
    devPort: number(env.PORT, user.devPort ?? DEFAULTS.devPort),
    cache: {
      ttl: number(env.SEYO_CACHE_TTL, user.cache?.ttl ?? DEFAULTS.cache.ttl),
      stale: number(env.SEYO_CACHE_STALE, user.cache?.stale ?? DEFAULTS.cache.stale),
      max: number(env.SEYO_CACHE_MAX, user.cache?.max ?? DEFAULTS.cache.max),
    },
    vitals: { sample: Math.min(1, Math.max(0, number(env.SEYO_VITALS_SAMPLE, user.vitals?.sample ?? 1))) },
    noindex: env.SEYO_NOINDEX !== undefined ? /^(1|true|yes)$/i.test(env.SEYO_NOINDEX) : user.noindex === true,
    indexNowKey: env.SEYO_INDEXNOW_KEY ?? user.indexNowKey ?? '',
    inlineCss: number(env.SEYO_INLINE_CSS, user.inlineCss ?? 0),
    sessionCookie: env.SEYO_SESSION_COOKIE ?? user.sessionCookie ?? DEFAULTS.sessionCookie,
    headers: Object.fromEntries(Object.entries(user.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value])),
    trustProxy: env.SEYO_TRUST_PROXY !== undefined ? /^(1|true|yes)$/i.test(env.SEYO_TRUST_PROXY) : user.trustProxy === true,
    handle: typeof user.handle === 'function' ? user.handle : undefined,
    // Gizli: yalnızca ortam değişkeninden (.env) okunur
    purgeToken: env.SEYO_PURGE_TOKEN || undefined,
  }
}
