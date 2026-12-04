// SeyoJs — tarayıcıda Core Web Vitals ölçümü. Sayfa açıldıktan sonra, boş anda yüklenir;
// ölçümler sayfa gizlenirken tek istekte sunucuya gönderilir (sendBeacon sayfa kapanırken de ulaşır).
import { onCLS, onINP, onLCP, onTTFB, type Metric } from 'web-vitals'

export function reportVitals(endpoint: string, route: string) {
  const pending = new Map<string, { name: string; value: number; id: string }>()
  const add = ({ name, value, id }: Metric) => pending.set(name, { name, value, id })

  const flush = () => {
    if (!pending.size) return
    const body = JSON.stringify({ route, device: matchMedia('(max-width: 720px)').matches ? 'mobil' : 'masaüstü', metrics: [...pending.values()] })
    pending.clear()
    if (!navigator.sendBeacon?.(endpoint, body)) void fetch(endpoint, { method: 'POST', body, keepalive: true }).catch(() => {})
  }

  onCLS(add)
  onINP(add)
  onLCP(add)
  onTTFB(add)
  // Sayfa bir daha görünmeyebilir: gizlendiği anda gönder (pagehide, Safari için)
  addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
  addEventListener('pagehide', flush)
}
