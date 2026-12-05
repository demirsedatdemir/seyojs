import { pathToFileURL } from 'node:url'
// SeyoJs sunucusu: sayfaları sunucuda çizer, dosyaları önbellek başlıklarıyla ve sıkıştırarak sunar.
import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { loadConfig } from './config.js'
import { createCrawlLog } from './crawl.js'
import { submitIndexNow, validIndexNowKey } from './indexnow.js'
import { createVitals } from './vitals.js'


const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mjs': 'text/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.csv': 'text/csv; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
}
/** Varsayılan güvenlik başlıkları: tür tahminini kapatır, başka sitelerin sayfayı çerçeve içine almasını engeller, dışarıya yalnızca alan adını bildirir */
const SECURITY_HEADERS = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
  'referrer-policy': 'strict-origin-when-cross-origin',
}

const isText = (type) => /^(text\/|application\/(json|xml)|image\/svg)/.test(type)

/** İstemcinin kabul ettiği en iyi sıkıştırmayla gövdeyi hazırlar */
function compress(req, buffer, quality) {
  const accepts = String(req.headers['accept-encoding'] ?? '')
  if (buffer.length < 1024) return { body: buffer }
  if (/\bbr\b/.test(accepts)) {
    return { encoding: 'br', body: brotliCompressSync(buffer, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } }) }
  }
  if (/\bgzip\b/.test(accepts)) return { encoding: 'gzip', body: gzipSync(buffer) }
  return { body: buffer }
}

function send(req, res, status, type, text, headers = {}) {
  const { encoding, body } = compress(req, Buffer.from(text), 4)
  res.writeHead(status, {
    'content-type': type,
    'content-length': body.length,
    vary: 'Accept-Encoding',
    ...(encoding && { 'content-encoding': encoding }),
    ...headers,
  })
  res.end(req.method === 'HEAD' ? undefined : body)
}

/** Yayın adresi: ayarlarda verilmişse o, yoksa isteğin geldiği adres */
/**
 * Sitenin adresi. `siteUrl` verilmişse odur; yoksa istekten çıkarılır. İstek başlıkları istemcinin elindedir:
 * değerler sıkı denetlenir ve X-Forwarded-Host yalnızca `trustProxy` açıkken dikkate alınır.
 */
export function originOf(req, siteUrl, trustProxy = false) {
  if (siteUrl) return siteUrl
  const first = (value) => String(value ?? '').split(',')[0].trim()
  const proto = first(req.headers['x-forwarded-proto']) === 'https' ? 'https' : 'http'
  const host = (trustProxy && first(req.headers['x-forwarded-host'])) || first(req.headers.host)
  return `${proto}://${/^[a-z0-9.-]+(:\d{1,5})?$/i.test(host) || /^\[[0-9a-f:]+\](:\d{1,5})?$/i.test(host) ? host : 'localhost'}`
}

/** İstek hedefini çözer. "//baska.site" gibi hedefler (alan adı gibi yorumlanır, açık yönlendirmeye yol açar) ve bozuk adresler için undefined */
export function targetOf(raw = '/') {
  if (!raw.startsWith('/') || /^\/[/\\]/.test(raw)) return undefined
  try {
    const url = new URL(raw, 'http://localhost')
    return url.host === 'localhost' && !url.pathname.startsWith('//') ? url : undefined
  } catch {
    return undefined
  }
}

/** Özellik değerine yazılacak metin: tırnak ve işaretler değerin dışına çıkamaz */
const attr = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

// Sayfanın verisi çalıştırılan bir betik değil, JSON veri bloğudur: satır içi betiğe izin vermeyen
// sıkı bir Content-Security-Policy (script-src 'self') altında da okunur.
function documentOf(page, origin, assets, client = {}) {
  const icon = page.icon ? `<link rel="icon" href="${attr(page.icon)}">` : ''
  return `<!doctype html>
<html lang="${attr(page.lang)}"${page.htmlClass ? ` class="${attr(page.htmlClass)}"` : ''}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="${attr(page.themeColor)}">
    ${icon}
    ${page.head}
    ${assets.head}
  </head>
  <body>
    <div id="root">${page.body}</div>
    <script type="application/json" id="__SEYO__">${JSON.stringify({ origin, ...client }).replace(/</g, '\\u003c')}</script>
    <script type="module" src="${assets.entry}"></script>
  </body>
</html>
`
}

/** Derleme çıktısından, bir sayfanın ihtiyaç duyduğu stil ve kod dosyalarını bulur */
function assetsFrom(manifest, { inlineCss = 0, dir, srcDir, clientEntry } = {}) {
  // Küçük stil dosyaları HTML'in içine yazılır: tarayıcı ilk çizim için ayrı bir istek beklemez.
  // (Site içi geçişler HTML istemediğinden stil yeniden inmez; maliyeti yalnızca ilk açılışta birkaç kB'dir.)
  const inlined = new Map()
  const styleTag = (file) => {
    if (!inlined.has(file)) {
      const text = inlineCss > 0 && dir ? readFileSync(join(dir, file), 'utf8') : ''
      inlined.set(file, text && Buffer.byteLength(text) <= inlineCss ? `<style data-href="/${file}">${text.replace(/<\/style/gi, '<\\/style')}</style>` : `<link rel="stylesheet" href="/${file}">`)
    }
    return inlined.get(file)
  }
  const collect = (key, js, css, seen) => {
    const chunk = manifest[key]
    if (!chunk || seen.has(key)) return
    seen.add(key)
    js.add(chunk.file)
    for (const file of chunk.css ?? []) css.add(file)
    for (const dep of chunk.imports ?? []) collect(dep, js, css, seen)
  }
  return (modules, fonts) => {
    const js = new Set()
    const css = new Set()
    const seen = new Set()
    for (const key of [clientEntry, ...modules.map((m) => `${srcDir}/${m}.tsx`)]) collect(key, js, css, seen)
    const entry = '/' + manifest[clientEntry].file
    const head = [
      // Yazı tipleri stil dosyası okunmadan istenir; metin doğru yazı tipiyle ilk seferde görünür
      ...fonts.flatMap((f) => (manifest[f] ? [`<link rel="preload" as="font" type="font/woff2" crossorigin href="/${manifest[f].file}">`] : [])),
      ...[...css].map(styleTag),
      ...[...js].filter((f) => '/' + f !== entry).map((f) => `<link rel="modulepreload" href="/${f}">`),
    ].join('\n    ')
    return { head, entry }
  }
}

function staticFiles(root) {
  const cache = new Map()
  return (req, res, pathname) => {
    let decoded
    try {
      decoded = decodeURIComponent(pathname)
    } catch {
      return false
    }
    const file = normalize(join(root, decoded))
    if (!file.startsWith(root + sep)) return false
    // Denetimler istekteki yola değil, çözülmüş yola uygulanır ("/assets/../.vite/…" gibi yollar kuralı aşamasın).
    // Nokta ile başlayan dosya ve klasörler (.vite, .env…) sunulmaz; tek istisna /.well-known
    const served = '/' + file.slice(root.length + 1).split(sep).join('/')
    if (served.split('/').some((part) => part.startsWith('.') && part !== '.well-known')) return false
    if (!existsSync(file) || !statSync(file).isFile()) return false

    const type = TYPES[extname(file)] ?? 'application/octet-stream'
    // /assets altındaki dosyaların adında içerik özeti vardır: sonsuza dek önbelleğe alınabilir
    const cacheControl = served.startsWith('/assets/')
      ? 'public, max-age=31536000, immutable'
      : served.startsWith('/images/')
        ? 'public, max-age=2592000'
        : 'public, max-age=3600'

    if (!isText(type)) {
      res.writeHead(200, { 'content-type': type, 'content-length': statSync(file).size, 'cache-control': cacheControl })
      if (req.method === 'HEAD') res.end()
      else createReadStream(file).pipe(res)
      return true
    }

    const accepts = String(req.headers['accept-encoding'] ?? '')
    const variant = /\bbr\b/.test(accepts) ? 'br' : /\bgzip\b/.test(accepts) ? 'gzip' : 'raw'
    const key = `${file}:${variant}`
    let entry = cache.get(key)
    if (!entry) {
      // Metin dosyaları ilk istekte en yüksek oranda sıkıştırılır ve bellekte tutulur
      entry = compress(req, readFileSync(file), 11)
      cache.set(key, entry)
    }
    res.writeHead(200, {
      'content-type': type,
      'content-length': entry.body.length,
      'cache-control': cacheControl,
      vary: 'Accept-Encoding',
      ...(entry.encoding && { 'content-encoding': entry.encoding }),
    })
    res.end(req.method === 'HEAD' ? undefined : entry.body)
    return true
  }
}

/**
 * Sayfa önbelleği: çizilmiş HTML'i bellekte tutar.
 * - `ttl` saniye boyunca sayfa doğrudan bellekten verilir (HIT).
 * - Sonraki `stale` saniye boyunca eski sayfa hemen verilir, arkada yenisi hazırlanır (STALE).
 * - En çok `max` sayfa tutulur; dolunca en uzun süredir istenmeyen atılır.
 */
function createPageCache({ ttl, stale, max }) {
  const entries = new Map()
  const inflight = new Map()

  /** `type`: içerik türü (sayfa için HTML, veri ucu için JSON) */
  const store = (key, html, type = TYPES['.html']) => {
    const raw = Buffer.from(html)
    const entry = {
      raw,
      type,
      br: brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }),
      gzip: undefined,
      etag: `W/"${createHash('sha1').update(raw).digest('base64url').slice(0, 20)}"`,
      time: Date.now(),
      link: type === TYPES['.html'] ? linkHeaderOf(html) : '',
    }
    entries.delete(key)
    entries.set(key, entry)
    if (entries.size > max) entries.delete(entries.keys().next().value)
    return entry
  }

  return {
    store,
    /** @returns {{ entry: object, state: 'HIT' | 'STALE' } | undefined} */
    get(key) {
      const entry = entries.get(key)
      if (!entry) return
      const age = (Date.now() - entry.time) / 1000
      if (age > ttl + stale) {
        entries.delete(key)
        return
      }
      // Son kullanılanı sona al: atılma sırası en eski kullanılandan başlar
      entries.delete(key)
      entries.set(key, entry)
      return { entry, state: age <= ttl ? 'HIT' : 'STALE' }
    },
    /** Eski sayfayı arkada yeniler; aynı sayfa için aynı anda tek çizim yapılır */
    refresh(key, render, type) {
      if (inflight.has(key)) return
      const job = render()
        .then((html) => html && store(key, html, type))
        .catch((error) => console.error('SeyoJs önbellek yenileme hatası:', error))
        .finally(() => inflight.delete(key))
      inflight.set(key, job)
    },
    /** Verilen yolların (sorgu parametreli hâlleri dahil) önbelleğini siler */
    purge(paths) {
      if (!paths) {
        const n = entries.size
        entries.clear()
        return n
      }
      let n = 0
      for (const key of [...entries.keys()]) {
        const { pathname } = new URL(key)
        if (paths.includes(pathname)) {
          entries.delete(key)
          n++
        }
      }
      return n
    },
    get size() {
      return entries.size
    },
  }
}

/**
 * Sayfanın ilk çizim için istediği dosyaları (stil, yazı tipleri) Link başlığına da yazar.
 * Öndeki CDN (Cloudflare, Fastly…) bunu "103 Early Hints"e çevirir: tarayıcı, HTML daha gelmeden indirmeye başlar.
 */
export function linkHeaderOf(html) {
  const head = html.slice(0, html.indexOf('</head>'))
  const links = []
  for (const [tag] of head.matchAll(/<link\b[^>]*>/g)) {
    const href = /href="([^"]+)"/.exec(tag)?.[1]
    if (!href || !href.startsWith('/')) continue
    if (/rel="preload"[^>]*as="font"/.test(tag)) links.push(`<${href}>; rel=preload; as=font; type="font/woff2"; crossorigin`)
    else if (/rel="stylesheet"/.test(tag)) links.push(`<${href}>; rel=preload; as=style`)
  }
  return links.join(', ')
}

function sendCached(req, res, entry, state, cacheControl) {
  const headers = { 'content-type': entry.type ?? TYPES['.html'], 'cache-control': cacheControl, etag: entry.etag, vary: 'Accept-Encoding', 'x-seyo-cache': state, ...(entry.link && { link: entry.link }) }
  if (req.headers['if-none-match'] === entry.etag) {
    res.writeHead(304, headers)
    return res.end()
  }
  const accepts = String(req.headers['accept-encoding'] ?? '')
  let body = entry.raw
  if (/\bbr\b/.test(accepts)) {
    body = entry.br
    headers['content-encoding'] = 'br'
  } else if (/\bgzip\b/.test(accepts)) {
    body = entry.gzip ??= gzipSync(entry.raw)
    headers['content-encoding'] = 'gzip'
  }
  res.writeHead(200, { ...headers, 'content-length': body.length })
  res.end(req.method === 'HEAD' ? undefined : body)
}

function readBody(req, limit = 64 * 1024) {
  return new Promise((done, fail) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limit) {
        fail(new Error('İstek gövdesi çok büyük'))
        req.destroy()
      } else chunks.push(chunk)
    })
    req.on('end', () => done(Buffer.concat(chunks).toString('utf8')))
    req.on('error', fail)
  })
}

/**
 * Ayarlar seyo.config.js ve .env dosyalarından okunur (bkz. seyo/config.js).
 * @param {{ root?: string, dev?: boolean, port?: number }} options
 */
export async function start({ root = process.cwd(), dev = false, port } = {}) {
  root = resolve(root)
  const config = await loadConfig(root)
  port ??= dev ? config.devPort : config.port
  const clientEntry = `${config.srcDir}/entry-client.tsx`
  const serverEntry = `${config.srcDir}/entry-server.tsx`
  const server = createHttpServer()
  let vite
  let serveStatic
  let renderer
  let assetsOf

  if (dev) {
    const { createServer } = await import('vite')
    // Canlı yenileme bağlantısı sitenin kendi sunucusundan geçer: ayrı port açılmaz, aynı anda birden çok proje çalışabilir
    vite = await createServer({ root, appType: 'custom', server: { middlewareMode: true, hmr: { server } } })
    assetsOf = (_modules, fonts) => ({
      head: [...fonts.map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${f}">`), ...config.devStyles.map((href) => `<link rel="stylesheet" href="${href}">`)].join('\n    '),
      entry: '/' + clientEntry,
    })
  } else {
    const client = join(root, 'dist/client')
    serveStatic = staticFiles(client)
    assetsOf = assetsFrom(JSON.parse(readFileSync(join(client, '.vite/manifest.json'), 'utf8')), { inlineCss: config.inlineCss, dir: client, srcDir: config.srcDir, clientEntry })
    renderer = (await import(pathToFileURL(join(root, 'dist/server/entry-server.js')).href)).default
  }

  const { ttl, stale, max } = config.cache
  const pages = !dev && ttl > 0 ? createPageCache({ ttl, stale, max }) : undefined
  const purgeToken = config.purgeToken
  // IndexNow: anahtar ve yayın adresi tanımlıysa değişen adresler arama motorlarına bildirilir
  const indexNowKey = validIndexNowKey(config.indexNowKey) ? config.indexNowKey : undefined
  if (config.indexNowKey && !indexNowKey) console.warn('  IndexNow anahtarı geçersiz (8–128 karakter; harf, rakam, tire). Bildirim kapalı.')
  // Gerçek kullanıcı hız ölçümü ve tarama kaydı yalnızca yayın sunucusunda tutulur
  const vitals = !dev && config.vitals.sample > 0 ? createVitals() : undefined
  const crawl = dev ? undefined : createCrawlLog()
  const clientConfig = vitals ? { vitals: { endpoint: '/__seyo/vitals', sample: config.vitals.sample } } : {}
  // Test/önizleme ortamı: hiçbir sayfa dizine girmesin (robots.txt ile engellemek yetmez; Google etiketi görmeli)
  const noindex = config.noindex
  // Her yanıta eklenen güvenlik başlıkları; seyo.config.js → headers ile değiştirilir, boş değer başlığı kaldırır
  const securityHeaders = Object.entries({ ...SECURITY_HEADERS, ...config.headers }).filter(([, value]) => value)
  if (!dev && !config.siteUrl) console.warn('  siteUrl boş: canonical ve sitemap adresleri isteğin Host başlığından üretilir. Yayında siteUrl (ya da SITE_URL) verin.')
  if (noindex) console.warn('  SEYO_NOINDEX açık: bütün yanıtlar "X-Robots-Tag: noindex, nofollow" ile gönderiliyor.')

  /** Yönetim uçları için: Authorization: Bearer <SEYO_PURGE_TOKEN>. Süresi sabit karşılaştırma */
  const authorized = (req) => {
    if (!purgeToken) return false
    const given = createHash('sha256').update(String(req.headers.authorization ?? '')).digest()
    return timingSafeEqual(given, createHash('sha256').update(`Bearer ${purgeToken}`).digest())
  }

  const sessionCookie = new RegExp(`(^|;\\s*)${config.sessionCookie.replace(/[^\w-]/g, '')}=`)
  // Tarayıcı her seferinde sunucuya sorar (304 ile hızlı yanıt alır); aradaki CDN sayfayı ttl kadar saklayabilir
  const PUBLIC = `public, max-age=0, s-maxage=${ttl}, stale-while-revalidate=${stale}`
  const PRIVATE = 'private, no-cache'

  /** Sayfayı çizer; { redirect } ya da { status, html, cacheable } döner */
  async function renderPage(url, origin, headers = {}) {
    const app = dev ? (await vite.ssrLoadModule('/' + serverEntry)).default : renderer
    const page = await app.render(url.pathname + url.search, origin, { headers })
    if (page.redirect) return { status: page.status, redirect: page.redirect }
    // Veri yükleyicilerin verisi HTML'e yazılır: tarayıcı ilk çizimi aynı veriyle yapar
    let html = documentOf(page, origin, assetsOf(page.modules, page.fonts), { ...clientConfig, ...(Object.keys(page.data ?? {}).length && { data: page.data }) })
    if (dev) html = await vite.transformIndexHtml(url.pathname, html)
    return { status: page.status, html, cacheable: page.cacheable && page.status === 200 }
  }

  async function handle(req, res) {
    for (const [name, value] of securityHeaders) res.setHeader(name, value)
    const url = targetOf(req.url)
    if (!url) return send(req, res, 400, TYPES['.txt'], 'Bad Request')
    const origin = originOf(req, config.siteUrl, config.trustProxy)
    if (noindex) res.setHeader('x-robots-tag', 'noindex, nofollow')

    if (crawl) {
      const started = performance.now()
      res.on('finish', () => crawl.record({ userAgent: req.headers['user-agent'], path: url.pathname + url.search, status: res.statusCode, ms: Math.round(performance.now() - started) }))
    }

    // Sitenin kendi uçları (seyo.config.js → handle): yanıtı yazıp true dönerse istek bitmiştir
    if (config.handle && url.pathname !== '/__seyo' && !url.pathname.startsWith('/__seyo/')) {
      if ((await config.handle(req, res, { url, dev, root })) === true || res.writableEnded) return
    }

    // Tarayıcıdan gelen hız ölçümleri (herkese açık; gövde küçük ve sıkı denetlenir)
    if (url.pathname === '/__seyo/vitals') {
      if (!vitals) return send(req, res, 404, TYPES['.txt'], 'Not Found')
      if (req.method !== 'POST') return send(req, res, 405, TYPES['.txt'], 'Method Not Allowed', { allow: 'POST' })
      try {
        vitals.record(JSON.parse(await readBody(req, 2048)))
      } catch {
        return send(req, res, 400, TYPES['.txt'], 'Bad Request')
      }
      res.writeHead(204)
      return res.end()
    }

    // Durum özeti: hız ölçümleri (75. yüzdelik), bot ziyaretleri ve botların hata aldığı adresler
    //   GET /__seyo/stats   Authorization: Bearer <SEYO_PURGE_TOKEN>
    if (url.pathname === '/__seyo/stats') {
      if (!purgeToken) return send(req, res, 404, TYPES['.txt'], 'Not Found')
      if (!authorized(req)) return send(req, res, 401, TYPES['.txt'], 'Unauthorized')
      return send(req, res, 200, TYPES['.json'], JSON.stringify({ vitals: vitals?.summary() ?? [], crawl: crawl?.summary() ?? {} }, null, 2), { 'cache-control': 'no-store' })
    }

    // Önbellek temizleme: fiyat/stok değişince arka uç bu ucu çağırır
    //   POST /__seyo/purge   Authorization: Bearer <SEYO_PURGE_TOKEN>   { "paths": ["/urun/..."] }  ya da  { "all": true }
    if (url.pathname === '/__seyo/purge') {
      if (!purgeToken || !pages) return send(req, res, 404, TYPES['.txt'], 'Not Found')
      if (req.method !== 'POST') return send(req, res, 405, TYPES['.txt'], 'Method Not Allowed', { allow: 'POST' })
      if (!authorized(req)) return send(req, res, 401, TYPES['.txt'], 'Unauthorized')
      let body
      try {
        body = JSON.parse((await readBody(req)) || '{}')
      } catch {
        return send(req, res, 400, TYPES['.txt'], 'Bad Request')
      }
      const paths = Array.isArray(body.paths) ? body.paths.filter((p) => typeof p === 'string') : undefined
      if (!paths && body.all !== true) return send(req, res, 400, TYPES['.txt'], 'Bad Request')
      // Değişen adresler IndexNow ile bildirilir ("notify": false ile kapatılır). Yanıt beklenmez
      let notified = 0
      if (paths?.length && indexNowKey && config.siteUrl && body.notify !== false) {
        notified = paths.length
        submitIndexNow({ siteUrl: config.siteUrl, key: indexNowKey, urls: paths })
          .then((r) => r.ok || console.warn(`  IndexNow bildirimi reddedildi (${r.status})`))
          .catch((error) => console.warn(`  IndexNow bildirimi gönderilemedi: ${error.message}`))
      }
      return send(req, res, 200, TYPES['.json'], JSON.stringify({ purged: pages.purge(paths), notified }))
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(req, res, 405, TYPES['.txt'], 'Method Not Allowed', { allow: 'GET, HEAD' })
    }
    if (serveStatic?.(req, res, url.pathname)) return

    // Sondaki eğik çizgi: aynı sayfa iki ayrı adreste dizine girmesin
    if (url.pathname.length > 1 && url.pathname.endsWith('/')) {
      res.writeHead(301, { location: url.pathname.replace(/\/+$/, '') + url.search })
      return res.end()
    }

    // IndexNow anahtar dosyası: arama motoru, bildirimi gönderenin site sahibi olduğunu bununla doğrular
    if (indexNowKey && url.pathname === `/${indexNowKey}.txt`) return send(req, res, 200, TYPES['.txt'], indexNowKey)

    const sitemapPart = /^\/sitemap(?:-(\d+))?\.xml$/.exec(url.pathname)
    if (url.pathname === '/robots.txt' || sitemapPart) {
      const app = dev ? (await vite.ssrLoadModule('/' + serverEntry)).default : renderer
      const headers = { 'cache-control': dev ? 'no-cache' : 'public, max-age=3600' }
      if (url.pathname === '/robots.txt') return send(req, res, 200, TYPES['.txt'], app.robots(origin), headers)
      const xml = await app.sitemap(origin, sitemapPart[1] ? Number(sitemapPart[1]) : undefined)
      if (xml !== undefined) return send(req, res, 200, TYPES['.xml'], xml, headers)
    }

    // Ürün akışları (ör. Google Merchant): arka uç verisi değiştikçe yeniden üretilir, bir saat saklanabilir
    if (url.pathname.endsWith('.xml')) {
      const app = dev ? (await vite.ssrLoadModule('/' + serverEntry)).default : renderer
      const feed = await app.feed(url.pathname, origin)
      if (feed !== undefined) return send(req, res, 200, TYPES['.xml'], feed, { 'cache-control': dev ? 'no-cache' : 'public, max-age=3600' })
    }

    // Oturum açmış kullanıcıya kişiye özel sayfa çıkabilir: önbellekten verme, önbelleğe de yazma
    const shared = pages && !sessionCookie.test(String(req.headers.cookie ?? ''))
    const key = origin + url.pathname + url.search

    // Sayfa geçişlerinde tarayıcı yalnızca veriyi ister: GET /__seyo/data?path=/urun/x
    // Veri yükleyiciler sunucuda çalışır; sayfalarla aynı önbellek ve temizleme kuralları geçerlidir.
    if (url.pathname === '/__seyo/data') {
      const path = url.searchParams.get('path') ?? ''
      if (!path.startsWith('/') || path.startsWith('//')) return send(req, res, 400, TYPES['.txt'], 'Bad Request')
      const target = new URL(path, 'http://localhost')
      const dataKey = `${origin}${target.pathname}${target.search}#data`
      const robots = { 'x-robots-tag': 'noindex' }
      const load = async (headers) => {
        const app = dev ? (await vite.ssrLoadModule('/' + serverEntry)).default : renderer
        const result = await app.data(target.pathname + target.search, origin, { headers })
        return { json: JSON.stringify({ data: result.data }), cacheable: result.cacheable }
      }
      if (shared) {
        const hit = pages.get(dataKey)
        if (hit) {
          if (hit.state === 'STALE') pages.refresh(dataKey, () => load({}).then((fresh) => (fresh.cacheable ? fresh.json : (pages.purge([target.pathname]), undefined))), TYPES['.json'])
          for (const [name, value] of Object.entries(robots)) res.setHeader(name, value)
          return sendCached(req, res, hit.entry, hit.state, PUBLIC)
        }
      }
      const result = await load(shared ? {} : req.headers)
      for (const [name, value] of Object.entries(robots)) res.setHeader(name, value)
      if (shared && result.cacheable) return sendCached(req, res, pages.store(dataKey, result.json, TYPES['.json']), 'MISS', PUBLIC)
      return send(req, res, 200, TYPES['.json'], result.json, { 'cache-control': PRIVATE })
    }

    if (shared) {
      const hit = pages.get(key)
      if (hit) {
        if (hit.state === 'STALE') {
          pages.refresh(key, () => renderPage(url, origin).then((fresh) => (fresh.cacheable ? fresh.html : (pages.purge([url.pathname]), undefined))))
        }
        return sendCached(req, res, hit.entry, hit.state, PUBLIC)
      }
    }

    // Kişiye özel istekte (oturum çerezi) yükleyiciler isteğin başlıklarını görür; paylaşılan sayfada görmez
    const page = await renderPage(url, origin, shared ? {} : req.headers)
    if (page.redirect) {
      res.writeHead(page.status, { location: page.redirect })
      return res.end()
    }
    if (shared && page.cacheable) return sendCached(req, res, pages.store(key, page.html), 'MISS', PUBLIC)
    const link = dev ? '' : linkHeaderOf(page.html)
    send(req, res, page.status, TYPES['.html'], page.html, { 'cache-control': PRIVATE, ...(pages && { 'x-seyo-cache': 'BYPASS' }), ...(link && { link }) })
  }

  server.on('request', (req, res) => {
    const run = () =>
      handle(req, res).catch((error) => {
        vite?.ssrFixStacktrace(error)
        console.error(error)
        if (res.headersSent) return res.end()
        send(req, res, 500, TYPES['.html'], `<!doctype html><meta charset="utf-8"><title>Hata</title><h1>Bir şeyler ters gitti</h1>${dev ? `<pre>${String(error.stack).replace(/</g, '&lt;')}</pre>` : ''}`)
      })
    if (vite) vite.middlewares(req, res, run)
    else run()
  })

  await new Promise((done) => server.listen(port, done))
  console.log(`SeyoJs ${dev ? 'geliştirme' : 'yayın'} sunucusu: http://localhost:${port}`)
  return server
}
