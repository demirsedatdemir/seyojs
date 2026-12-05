/// <reference types="vite/client" />
// SeyoJs — uygulama tanımı, sayfalar ve yönlendirme.
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { matchRoutes, useLocation, type Location, useNavigate, useNavigationType, useParams, useRoutes, type RouteObject } from 'react-router'
import { applyHead, headOf, type Seo, type SeoContext, type Site } from './head'

export type { Seo, SeoContext, Site } from './head'
export { merchantFeed, type MerchantItem } from './merchant'

type Module = Record<string, ComponentType>
type ModuleLoader = () => Promise<unknown>

export interface SitemapEntry {
  path: string
  /**
   * Sayfanın içeriğinin son değiştiği gün (YYYY-AA-GG ya da tam ISO tarihi). Google yalnızca
   * tutarlı biçimde doğru olan tarihe güvenir: gerçek değişiklik tarihi bilinmiyorsa yazılmaz.
   */
  lastmod?: string
  /** Sayfadaki önemli görseller (görsel araması için); en çok 1000 */
  images?: string[]
}

export interface App {
  site: Site
  routes: RouteObject[]
  /** Sağlayıcılar ve hata sınırı gibi bütün sayfaları saran katman */
  shell: ComponentType<{ children: ReactNode }>
  /** sitemap.xml içine girecek sayfalar */
  sitemap: () => SitemapEntry[] | Promise<SitemapEntry[]>
  /** Tek sitemap dosyasındaki en çok adres; aşılırsa /sitemap.xml bir dizin olur. Varsayılan 25.000 (sınır 50.000) */
  sitemapSize?: number
  /**
   * robots.txt içinde taranması istenmeyen yollar. Dizine girmemesi istenen sayfalar buraya yazılmaz:
   * onlar `noindex` ile işaretlenir ve Google'ın etiketi görebilmesi için taranabilir kalmalıdır.
   */
  disallow: string[]
  /**
   * Sunucunun XML olarak sunduğu akışlar (ör. Google Merchant ürün akışı): yol → içerik.
   * `abs` yolu tam adrese çevirir.
   */
  feeds?: Record<string, (abs: (path: string) => string) => string | Promise<string>>
}

export const defineApp = (app: App) => app

/** Veri yükleyicinin aldığı bilgi. Yükleyici yalnızca sunucuda çalışır */
export interface LoadContext {
  params: Record<string, string | undefined>
  url: URL
  /** Yolu tam adrese çevirir */
  abs: (path: string) => string
  /** İsteğin başlıkları (ör. oturum çerezi: headers.cookie) */
  headers: Record<string, string | undefined>
}

/**
 * Veri yükleyici: sayfa çizilmeden önce sunucuda çalışır (veritabanı, arka uç API'si…).
 * Döndürdüğü değer JSON'a çevrilebilir olmalıdır; sayfa `useData()` ile, SEO işlevi `ctx.data` ile okur.
 */
export type Loader<T = unknown> = (ctx: LoadContext) => T | Promise<T>

/** Bir adresteki bütün yükleyicilerin verisi: anahtar → veri */
export type PageData = Record<string, unknown>

interface Handle {
  // oxlint-disable-next-line typescript/no-explicit-any -- her rota kendi veri türünü bilir
  seo?: (ctx: SeoContext<any>) => Seo
  /** Sayfanın kod dosyası (ör. pages/Listing); sunucu ön yükleme için kullanır */
  module?: string
  code?: () => Promise<Module>
  /** Veri yükleyici ve verinin anahtarı */
  load?: Loader
  key?: string
}

const DataContext = createContext<{ data: PageData; innermost?: string }>({ data: {} })
const KeyContext = createContext<string | undefined>(undefined)

/**
 * Sayfanın veri yükleyicisinden gelen veriyi okur.
 * - `page()` ile tanımlanan sayfanın içinde anahtarsız çağrılır: o sayfanın verisini verir.
 * - Başka yerde (ör. `seo(fn, { load, key })` ile veri yüklenen yerleşim) anahtar verilir: useData('layout').
 */
export function useData<T = unknown>(key?: string): T {
  const { data, innermost } = useContext(DataContext)
  const own = useContext(KeyContext)
  return data[key ?? own ?? innermost ?? ''] as T
}

const loaded = new Map<string, Module>()
const pending = new Map<string, Promise<Module>>()

function Page({ id, name, keyBy, dataKey }: { id: string; name: string; keyBy?: string; dataKey?: string }) {
  const params = useParams()
  // Sayfanın kodu, sayfa gösterilmeden önce yüklenir (bkz. Root)
  const Component = loaded.get(id)?.[name]
  if (!Component) throw new Error(`SeyoJs: "${id}" sayfasında "${name}" bulunamadı`)
  return (
    <KeyContext.Provider value={dataKey}>
      <Component key={keyBy ? params[keyBy] : undefined} />
    </KeyContext.Provider>
  )
}

/**
 * Sayfa tanımlayıcısı üretir. `modules`, import.meta.glob ile verilen sayfa dosyalarıdır;
 * her sayfa ayrı pakete bölünür ve yalnızca açıldığında indirilir.
 *
 *   const page = createPages(import.meta.glob('./pages/*.tsx'))
 *   { path: 'urunler', ...page('pages/Listing', { seo: () => ({ title: 'Ürünler' }) }) }
 *   { path: 'urun/:slug', ...page('pages/Product', { load: ({ params }) => api.product(params.slug), seo: ({ data }) => ({ title: data.title }) }) }
 */
export function createPages(modules: Record<string, ModuleLoader>) {
  return function page(
    id: string,
    // oxlint-disable-next-line typescript/no-explicit-any -- her sayfa kendi veri türünü bilir
    options: { name?: string; keyBy?: string; seo?: (ctx: SeoContext<any>) => Seo; load?: Loader; key?: string } = {},
  ): Pick<RouteObject, 'element' | 'handle'> {
    const importer = modules[`./${id}.tsx`]
    if (!importer) throw new Error(`SeyoJs: "${id}" sayfası bulunamadı`)
    // Geliştirmede sunucu her istekte dosyanın güncel hâlini alır; yoksa düzenlenen sayfa eski hâliyle çizilir
    const alwaysFresh = import.meta.env.DEV && import.meta.env.SSR
    const load = () => {
      let p = alwaysFresh ? undefined : pending.get(id)
      if (!p) {
        p = importer().then((m) => {
          loaded.set(id, m as Module)
          return m as Module
        })
        pending.set(id, p)
      }
      return p
    }
    const key = options.load ? (options.key ?? id) : undefined
    const handle: Handle = { seo: options.seo, module: id, code: load, load: options.load, key }
    return { element: <Page id={id} name={options.name ?? 'default'} keyBy={options.keyBy} dataKey={key} />, handle }
  }
}

/**
 * Kod bölünmeyen (ilk pakette gelen) rotalar için SEO tanımı. Veri de yüklenecekse anahtar zorunludur;
 * bileşen veriyi o anahtarla okur:
 *
 *   { element: <Layout />, ...seo(layoutSeo, { load: loadMenu, key: 'layout' }), children: [...] }   →   useData('layout')
 */
// oxlint-disable-next-line typescript/no-explicit-any -- her rota kendi veri türünü bilir
export const seo = (fn: (ctx: SeoContext<any>) => Seo, options?: { load: Loader; key: string }): Pick<RouteObject, 'handle'> => ({
  handle: { seo: fn, load: options?.load, key: options?.key } satisfies Handle,
})

export interface Resolved {
  /** Birleştirilmiş SEO bilgisi (ilk okunduğunda hesaplanır; veri yükleyicisi olan rotalarda veri verilmiş olmalıdır) */
  readonly seo: Seo
  /** Eşleşen sayfaların kod dosyaları */
  modules: string[]
  /** Eşleşen rotalardan en az birinin veri yükleyicisi var mı? */
  hasLoaders: boolean
  /** En içteki veri yükleyicinin anahtarı */
  innermost?: string
  preload: () => Promise<unknown>
  /** Veri yükleyicileri çalıştırır (yalnızca sunucuda çağrılır) */
  load: (headers?: Record<string, string | undefined>) => Promise<PageData>
}

/** Adrese karşılık gelen sayfaları bulur; SEO bilgisini dıştan içe birleştirir */
export function resolve(app: App, url: URL, origin: string, data: PageData = {}): Resolved {
  const matches = matchRoutes(app.routes, url.pathname) ?? []
  const abs = (path: string) => origin + path
  const handles = matches.map((m) => ({ handle: m.route.handle as Handle | undefined, params: m.params }))
  const loaders = handles.filter(({ handle }) => handle?.load && handle.key)
  let merged: Seo | undefined
  return {
    get seo() {
      if (!merged) {
        merged = {}
        for (const { handle, params } of handles) {
          if (handle?.seo) merged = { ...merged, ...handle.seo({ params, url, abs, data: handle.key ? data[handle.key] : undefined }) }
        }
      }
      return merged
    },
    modules: handles.flatMap(({ handle }) => (handle?.module ? [handle.module] : [])),
    hasLoaders: loaders.length > 0,
    innermost: loaders.at(-1)?.handle?.key,
    preload: () => Promise.all(handles.map(({ handle }) => handle?.code?.())),
    // Yükleyiciler birbirini beklemez: hepsi aynı anda çalışır
    load: async (headers = {}) =>
      Object.fromEntries(await Promise.all(loaders.map(async ({ handle, params }) => [handle!.key!, await handle!.load!({ params, url, abs, headers })] as const))),
  }
}

/**
 * Tarayıcıda: bir adresin veri yükleyici çıktısını sunucudan ister (anahtar → veri), sayfayı değiştirmeden.
 * Sayfa geçişlerinde SeyoJs kendisi çağırır; "daha fazla yükle" / sonsuz kaydırma için doğrudan da kullanılır:
 *
 *   const more = (await fetchData(`/filmler?cursor=${next}`))['pages/Movies'] as MoviesData
 *
 * Sonuç 15 saniye bellekte tutulur (bağlantı ön yüklemesiyle tıklamayı birleştirir).
 */
const dataRequests = new Map<string, { at: number; promise: Promise<PageData> }>()
export function fetchData(path: string): Promise<PageData> {
  const hit = dataRequests.get(path)
  if (hit && Date.now() - hit.at < 15000) return hit.promise
  const promise = fetch(`/__seyo/data?path=${encodeURIComponent(path)}`, { headers: { accept: 'application/json' } })
    .then((response) => {
      if (!response.ok) throw new Error(`SeyoJs: veri alınamadı (${response.status})`)
      return response.json() as Promise<{ data: PageData }>
    })
    .then((body) => body.data)
  promise.catch(() => dataRequests.delete(path))
  dataRequests.set(path, { at: Date.now(), promise })
  if (dataRequests.size > 50) dataRequests.delete(dataRequests.keys().next().value!)
  return promise
}

let announcer: HTMLElement | undefined

/**
 * Sayfa geçişini, tam sayfa yüklemesindeki gibi duyurur: odak belgenin başındaki görünmez bir öğeye alınır ve
 * öğenin metni yeni sayfanın başlığıdır. Ekran okuyucu başlığı okur; klavyede Tab yeniden sayfanın başından
 * (varsa "içeriğe geç" bağlantısından) başlar. Odak eski sayfadaki, belki artık var olmayan bağlantıda kalmaz.
 */
function announcePage() {
  if (!announcer) {
    announcer = document.createElement('p')
    announcer.tabIndex = -1
    announcer.setAttribute('data-seyo-announcer', '')
    announcer.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;outline:none'
    document.body.prepend(announcer)
  }
  announcer.textContent = document.title
  announcer.focus({ preventScroll: true })
}

// Geri/ileri tuşu ve yenileme için kaydırma konumları: geçmiş kaydının anahtarı + adres → konum.
// Sekme kapanana dek saklanır. Tarayıcının kendi geri yüklemesi kapatılır: yeni sayfa (kodu ve verisi)
// hazır olmadan, hâlâ ekranda duran eski sayfayı kaydırırdı.
const SCROLL_KEY = 'seyo.scroll'
const positions = new Map<string, number>()
let scrollId = ''
const scrollIdOf = (location: Location) => `${location.key}:${location.pathname}${location.search}`

/** Sayfa değiştikçe başlığı, SEO etiketlerini ve <html> sınıfını günceller; kaydırma konumunu ve odağı yönetir */
function HeadSync({ app, origin, location, data }: { app: App; origin: string; location: Location; data: PageData }) {
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const first = useRef(true)
  const key = location.pathname + location.search

  useLayoutEffect(() => {
    const url = new URL(key, origin)
    const { seo: current } = resolve(app, url, origin, data)
    if (current.redirect) {
      navigate(current.redirect, { replace: true })
      return
    }
    document.documentElement.className = current.htmlClass ?? ''
    // İlk açılışta etiketleri sunucu zaten yazdı
    if (first.current) first.current = false
    else applyHead(headOf(app.site, current, url, origin))
  }, [app, key, navigate, origin, data])

  // Kaydırma konumu, o an ekranda duran sayfanın kaydına yazılır
  const id = scrollIdOf(location)
  useLayoutEffect(() => {
    scrollId = id
  }, [id])

  useEffect(() => {
    try {
      for (const [k, y] of JSON.parse(sessionStorage.getItem(SCROLL_KEY) || '[]') as [string, number][]) if (!positions.has(k)) positions.set(k, y)
    } catch {
      // Depolama kapalı ya da kayıt bozuk: konumlar yalnızca bu sayfa açıkken tutulur
    }
    history.scrollRestoration = 'manual'
    // Yenileme ya da başka siteden geri dönüş: kalınan yere dön
    const saved = positions.get(scrollId)
    if (saved) window.scrollTo(0, saved)
    const onScroll = () => positions.set(scrollId, window.scrollY)
    const save = () => {
      try {
        sessionStorage.setItem(SCROLL_KEY, JSON.stringify([...positions].slice(-100)))
      } catch {
        // Depolama dolu ya da kapalı
      }
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', save)
      history.scrollRestoration = 'auto'
    }
  }, [])

  // Yeni sayfaya geçince en üste dön ve sayfayı duyur; geri/ileri tuşunda kalınan yere dön;
  // filtre gibi yalnızca sorgu değişikliklerinde yerinde kal
  const scrolledFor = useRef(location.pathname)
  useEffect(() => {
    if (scrolledFor.current === location.pathname) return
    scrolledFor.current = location.pathname
    // Sekme gibi aynı görünümün içindeki geçişler yerinde kalabilir: <Link to="…" state={{ scroll: false }}>
    if ((location.state as { scroll?: boolean } | null)?.scroll === false) return
    window.scrollTo(0, navigationType === 'POP' ? (positions.get(scrollIdOf(location)) ?? 0) : 0)
    announcePage()
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- yol her değiştiğinde çalışmalı
  }, [location.pathname])

  return null
}

/**
 * Uygulamanın kökü: sunucuda StaticRouter, tarayıcıda BrowserRouter içinde çizilir.
 * Başka bir sayfaya geçerken, yeni sayfanın kodu ve (varsa) verisi gelene dek eski sayfa ekranda kalır;
 * boş ekran ya da "yükleniyor" yazısı görünmez.
 */
export function Root({ app, origin, data: initial = {} }: { app: App; origin: string; data?: PageData }) {
  const location = useLocation()
  const [shown, setShown] = useState({ location, data: initial })
  const target = location.pathname + location.search
  const current = shown.location.pathname + shown.location.search
  const next = useMemo(() => resolve(app, new URL(target, origin), origin), [app, origin, target])

  // Beklemeye gerek olmayan geçişler: aynı adres (yalnızca # ya da durum değişti) ya da
  // aynı sayfada, veri yükleyicisi olmayan sorgu değişikliği (filtre, sıralama)
  if (location !== shown.location && (target === current || (location.pathname === shown.location.pathname && !next.hasLoaders))) {
    setShown({ location, data: shown.data })
  }

  useEffect(() => {
    if (location === shown.location) return
    let cancelled = false
    Promise.all([next.preload(), next.hasLoaders ? fetchData(target) : {}]).then(
      ([, data]) => !cancelled && setShown({ location, data }),
      () => {
        if (cancelled) return
        // Veri alınamadıysa sayfayı sunucudan iste (hata sayfasını da sunucu çizer);
        // yalnızca kod inemediyse yine de geç: hata sınırı devreye girer
        if (next.hasLoaders) window.location.assign(target)
        else setShown({ location, data: {} })
      },
    )
    return () => {
      cancelled = true
    }
  }, [location, shown.location, next, target])

  // Bağlantı ön yükleme: fare üstüne gelince, dokununca ya da klavyeyle odaklanınca hedef sayfanın
  // kodu indirilir; tıklama geldiğinde sayfa beklemeden açılır. Veri tasarrufu açıksa yapılmaz.
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
    const seen = new Set<string>()
    const warm = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || link.origin !== window.location.origin || link.target || link.hasAttribute('download') || seen.has(link.pathname)) return
      seen.add(link.pathname)
      const found = resolve(app, new URL(link.href), origin)
      void found.preload().catch(() => seen.delete(link.pathname))
      // Verisi sunucudan gelen sayfada veri de önceden istenir (kısa süre saklanır, tıklama onu kullanır)
      if (found.hasLoaders) void fetchData(link.pathname + link.search).catch(() => seen.delete(link.pathname))
    }
    const options = { passive: true, capture: true }
    document.addEventListener('pointerover', warm, options)
    document.addEventListener('touchstart', warm, options)
    document.addEventListener('focusin', warm, options)
    return () => {
      document.removeEventListener('pointerover', warm, options)
      document.removeEventListener('touchstart', warm, options)
      document.removeEventListener('focusin', warm, options)
    }
  }, [app, origin])

  const element = useRoutes(app.routes, shown.location)
  const innermost = useMemo(() => resolve(app, new URL(current, origin), origin).innermost, [app, origin, current])
  const context = useMemo(() => ({ data: shown.data, innermost }), [shown.data, innermost])
  const Shell = app.shell
  return (
    <DataContext.Provider value={context}>
      <Shell>
        <HeadSync app={app} origin={origin} location={shown.location} data={shown.data} />
        {element}
      </Shell>
    </DataContext.Provider>
  )
}
