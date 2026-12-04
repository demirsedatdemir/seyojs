// SeyoJs — tarayıcı girişi: sunucunun gönderdiği HTML'i devralır (hydration).
import { StrictMode } from 'react'
import { hydrateRoot } from 'react-dom/client'
import { BrowserRouter, matchRoutes } from 'react-router'
import { resolve, Root, type App, type PageData } from './index'

declare global {
  interface Window {
    __SEYO__?: { origin: string; data?: PageData; vitals?: { endpoint: string; sample: number } }
  }
}

export async function hydrate(app: App) {
  const origin = window.__SEYO__?.origin ?? location.origin
  // Açılan sayfanın kodu hazır olmadan devralırsak sunucunun HTML'i kısa süre kaybolur
  await resolve(app, new URL(location.href), origin).preload()
  hydrateRoot(
    document.getElementById('root')!,
    <StrictMode>
      <BrowserRouter>
        {/* Sunucunun yüklediği veri HTML ile birlikte gelir: ilk çizim sunucununkiyle aynı olur */}
        <Root app={app} origin={origin} data={window.__SEYO__?.data} />
      </BrowserRouter>
    </StrictMode>,
  )

  // Gerçek kullanıcı hız ölçümü: sayfa açıldıktan sonra, boş anda yüklenir (ilk yüklemeyi yavaşlatmaz)
  const vitals = window.__SEYO__?.vitals
  if (vitals && Math.random() < vitals.sample) {
    // Ölçümler sayfa türüne göre toplanır: /urun/:slug gibi
    const route = '/' + (matchRoutes(app.routes, location.pathname) ?? []).map((m) => m.route.path).filter(Boolean).join('/')
    const start = () => void import('./vitals').then((m) => m.reportVitals(vitals.endpoint, route))
    if ('requestIdleCallback' in window) requestIdleCallback(start)
    else setTimeout(start, 200)
  }
}
