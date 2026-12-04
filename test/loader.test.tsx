import { Outlet } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { createPages, defineApp, seo, useData, type LoadContext, type Seo, type SeoContext } from '../runtime/index'
import { createRenderer } from '../runtime/server'

interface Product {
  slug: string
  title: string
}
const db: Record<string, Product> = { saat: { slug: 'saat', title: 'Gümüş Saat' } }

function ProductPage() {
  const product = useData<Product | null>()
  const menu = useData<string[]>('layout')
  return (
    <>
      <nav>{menu.join(',')}</nav>
      <h1>{product ? product.title : 'Yok'}</h1>
    </>
  )
}

function build(loadProduct = vi.fn(async ({ params }: LoadContext): Promise<Product | null> => db[params.slug ?? ''] ?? null), loadMenu = vi.fn(async () => ['Saat', 'Halı'])) {
  const page = createPages({ './pages/Product.tsx': async () => ({ default: ProductPage }), './pages/Plain.tsx': async () => ({ default: () => <h1>Düz</h1> }) })
  const productSeo = ({ data, params }: SeoContext<Product | null>): Seo => {
    if (!data) return { title: 'Bulunamadı', status: 404, noindex: true }
    if (params.slug !== data.slug) return { redirect: `/urun/${data.slug}` }
    return { title: data.title }
  }
  const app = defineApp({
    site: { name: 'Site', title: 'Site', description: 'Açıklama', lang: 'tr', locale: 'tr_TR', themeColor: '#fff' },
    shell: ({ children }) => <>{children}</>,
    routes: [
      {
        element: <Outlet />,
        ...seo(() => ({}), { load: loadMenu, key: 'layout' }),
        children: [
          { path: 'urun/:slug', ...page('pages/Product', { load: loadProduct, seo: productSeo }) },
          { path: 'duz', ...page('pages/Plain', { seo: () => ({ title: 'Düz' }) }) },
        ],
      },
    ],
    sitemap: () => [],
    disallow: [],
  })
  return { renderer: createRenderer(app), loadProduct, loadMenu }
}
const origin = 'https://site.com'

describe('veri yükleyici', () => {
  it('veri sayfa çizilmeden önce yüklenir; bileşen ve SEO işlevi aynı veriyi görür', async () => {
    const { renderer } = build()
    const page = await renderer.render('/urun/saat', origin)
    expect(page.status).toBe(200)
    expect(page.body).toContain('<h1>Gümüş Saat</h1>')
    expect(page.body).toContain('<nav>Saat,Halı</nav>')
    expect(page.head).toContain('<title>Gümüş Saat — Site</title>')
    expect(page.data).toEqual({ layout: ['Saat', 'Halı'], 'pages/Product': db.saat })
  })

  it('durum kodu ve yönlendirme veriye göre belirlenir', async () => {
    const { renderer } = build(vi.fn(async ({ params }: LoadContext): Promise<Product | null> => (params.slug === 'eski' ? db.saat : null)))
    const missing = await renderer.render('/urun/yok', origin)
    expect(missing.status).toBe(404)
    expect(missing.cacheable).toBe(false)
    expect(missing.body).toContain('<h1>Yok</h1>')
    expect(await renderer.render('/urun/eski', origin)).toMatchObject({ status: 301, redirect: '/urun/saat' })
  })

  it('yükleyici isteğin başlıklarını ve adresini alır; yükleyiciler birlikte çalışır', async () => {
    const { renderer, loadProduct, loadMenu } = build()
    await renderer.render('/urun/saat?renk=gri', origin, { headers: { cookie: 'session=1' } })
    const ctx = loadProduct.mock.calls[0][0]
    expect(ctx.headers.cookie).toBe('session=1')
    expect(ctx.url.searchParams.get('renk')).toBe('gri')
    expect(ctx.abs('/a')).toBe('https://site.com/a')
    expect(loadMenu).toHaveBeenCalledTimes(1)
  })

  it('veri ucu yalnızca veriyi döndürür ve önbelleğe alınabilirliği bildirir', async () => {
    const { renderer } = build()
    expect(await renderer.data('/urun/saat', origin)).toEqual({ data: { layout: ['Saat', 'Halı'], 'pages/Product': db.saat }, cacheable: true })
    expect((await renderer.data('/urun/yok', origin)).cacheable).toBe(false)
  })

  it('yükleyicisi olmayan sayfa yalnızca üst rotanın verisini taşır', async () => {
    const { renderer, loadProduct } = build()
    const page = await renderer.render('/duz', origin)
    expect(page.body).toContain('<h1>Düz</h1>')
    expect(page.data).toEqual({ layout: ['Saat', 'Halı'] })
    expect(loadProduct).not.toHaveBeenCalled()
  })

  it('yükleyici hata verirse çizim de hata verir (sunucu 500 döner)', async () => {
    const { renderer } = build(vi.fn(async (): Promise<Product | null> => Promise.reject(new Error('veritabanı kapalı'))))
    await expect(renderer.render('/urun/saat', origin)).rejects.toThrow('veritabanı kapalı')
  })
})
