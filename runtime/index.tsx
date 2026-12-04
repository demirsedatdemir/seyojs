/// <reference types="vite/client" />
// SeyoJs — uygulama tanımı, sayfalar ve yönlendirme.
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { matchRoutes, useLocation, type Location, useNavigate, useParams, useRoutes, type RouteObject } from 'react-router'
import { applyHead, headOf, type Seo, type SeoContext, type Site } from './head'

export type { Seo, SeoContext, Site } from './head'
export { merchantFeed, type MerchantItem } from './merchant'

type Module = Record<string, ComponentType>
type Loader = () => Promise<unknown>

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
  sitemap: () => SitemapEntry[]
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
  feeds?: Record<string, (abs: (path: string) => string) => string>
}

export const defineApp = (app: App) => app

interface Handle {
  seo?: (ctx: SeoContext) => Seo
  /** Sayfanın kod dosyası (ör. pages/Listing); sunucu ön yükleme için kullanır */
  module?: string
  load?: () => Promise<Module>
}

const loaded = new Map<string, Module>()
const pending = new Map<string, Promise<Module>>()

function Page({ id, name, keyBy }: { id: string; name: string; keyBy?: string }) {
  const params = useParams()
  // Sayfanın kodu, sayfa gösterilmeden önce yüklenir (bkz. Root)
  const Component = loaded.get(id)?.[name]
  if (!Component) throw new Error(`SeyoJs: "${id}" sayfasında "${name}" bulunamadı`)
  return <Component key={keyBy ? params[keyBy] : undefined} />
}

/**
 * Sayfa tanımlayıcısı üretir. `modules`, import.meta.glob ile verilen sayfa dosyalarıdır;
 * her sayfa ayrı pakete bölünür ve yalnızca açıldığında indirilir.
 *
 *   const page = createPages(import.meta.glob('./pages/*.tsx'))
 *   { path: 'urunler', ...page('pages/Listing', { seo: () => ({ title: 'Ürünler' }) }) }
 */
export function createPages(modules: Record<string, Loader>) {
  return function page(
    id: string,
    options: { name?: string; keyBy?: string; seo?: (ctx: SeoContext) => Seo } = {},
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
    const handle: Handle = { seo: options.seo, module: id, load }
    return { element: <Page id={id} name={options.name ?? 'default'} keyBy={options.keyBy} />, handle }
  }
}

/** Kod bölünmeyen (ilk pakette gelen) sayfalar için SEO tanımı */
export const seo = (fn: (ctx: SeoContext) => Seo): Pick<RouteObject, 'handle'> => ({ handle: { seo: fn } satisfies Handle })

export interface Resolved {
  seo: Seo
  /** Eşleşen sayfaların kod dosyaları */
  modules: string[]
  preload: () => Promise<unknown>
}

/** Adrese karşılık gelen sayfaları bulur; SEO bilgisini dıştan içe birleştirir */
export function resolve(app: App, url: URL, origin: string): Resolved {
  const matches = matchRoutes(app.routes, url.pathname) ?? []
  const abs = (path: string) => origin + path
  let merged: Seo = {}
  const handles = matches.map((m) => ({ handle: m.route.handle as Handle | undefined, params: m.params }))
  for (const { handle, params } of handles) {
    if (handle?.seo) merged = { ...merged, ...handle.seo({ params, url, abs }) }
  }
  return {
    seo: merged,
    modules: handles.flatMap(({ handle }) => (handle?.module ? [handle.module] : [])),
    preload: () => Promise.all(handles.map(({ handle }) => handle?.load?.())),
  }
}

/** Sayfa değiştikçe başlığı, SEO etiketlerini ve <html> sınıfını günceller */
function HeadSync({ app, origin, location }: { app: App; origin: string; location: Location }) {
  const navigate = useNavigate()
  const first = useRef(true)
  const key = location.pathname + location.search

  useLayoutEffect(() => {
    const url = new URL(key, origin)
    const { seo: current } = resolve(app, url, origin)
    if (current.redirect) {
      navigate(current.redirect, { replace: true })
      return
    }
    document.documentElement.className = current.htmlClass ?? ''
    // İlk açılışta etiketleri sunucu zaten yazdı
    if (first.current) first.current = false
    else applyHead(headOf(app.site, current, url, origin))
  }, [app, key, navigate, origin])

  // Yeni sayfaya geçince en üste dön; filtre gibi yalnızca sorgu değişikliklerinde yerinde kal
  const scrolledFor = useRef(location.pathname)
  useEffect(() => {
    if (scrolledFor.current === location.pathname) return
    scrolledFor.current = location.pathname
    window.scrollTo(0, 0)
    // oxlint-disable-next-line react/exhaustive-effect-dependencies -- yol her değiştiğinde çalışmalı
  }, [location.pathname])

  return null
}

/**
 * Uygulamanın kökü: sunucuda StaticRouter, tarayıcıda BrowserRouter içinde çizilir.
 * Başka bir sayfaya geçerken, yeni sayfanın kodu inene dek eski sayfa ekranda kalır;
 * boş ekran ya da "yükleniyor" yazısı görünmez.
 */
export function Root({ app, origin }: { app: App; origin: string }) {
  const location = useLocation()
  const [shown, setShown] = useState(location)
  // Aynı sayfada yalnızca sorgu değiştiyse (filtre, sıralama) beklemeye gerek yok
  if (location !== shown && location.pathname === shown.pathname) setShown(location)

  useEffect(() => {
    if (location.pathname === shown.pathname) return
    let cancelled = false
    const show = () => !cancelled && setShown(location)
    // Kod inemezse (bağlantı koptu) yine de geç: hata sınırı devreye girer
    resolve(app, new URL(location.pathname, origin), origin).preload().then(show, show)
    return () => {
      cancelled = true
    }
  }, [app, origin, location, shown.pathname])

  // Bağlantı ön yükleme: fare üstüne gelince, dokununca ya da klavyeyle odaklanınca hedef sayfanın
  // kodu indirilir; tıklama geldiğinde sayfa beklemeden açılır. Veri tasarrufu açıksa yapılmaz.
  useEffect(() => {
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return
    const seen = new Set<string>()
    const warm = (event: Event) => {
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
      if (!link || link.origin !== window.location.origin || link.target || link.hasAttribute('download') || seen.has(link.pathname)) return
      seen.add(link.pathname)
      void resolve(app, new URL(link.href), origin).preload().catch(() => seen.delete(link.pathname))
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

  const element = useRoutes(app.routes, shown)
  const Shell = app.shell
  return (
    <Shell>
      <HeadSync app={app} origin={origin} location={shown} />
      {element}
    </Shell>
  )
}
