// SeyoJs ayarları. Gizli değerler (SEYO_PURGE_TOKEN) buraya değil .env dosyasına yazılır.
// Aynı adlı ortam değişkeni verilirse buradaki değerin önüne geçer.
import { defineConfig } from 'seyojs/config'

export default defineConfig({
  // Yayın adresi (ör. https://ornek.com): canonical, paylaşım etiketleri ve sitemap bununla yazılır.
  // Boşsa isteğin geldiği adres kullanılır (yerelde uygundur); yayına çıkmadan önce doldurun.
  siteUrl: '',

  port: 3000,
  devPort: 5173,

  // Geliştirmede sayfayla birlikte bağlanan stil dosyaları (stilsiz ilk çizimi önler)
  devStyles: ['/src/site.css'],

  // Sayfa önbelleği (yalnızca yayın sunucusunda)
  cache: { ttl: 60, stale: 3600, max: 1000 },

  // Gerçek kullanıcı hız ölçümü: ölçüm gönderen ziyaretçi oranı (1 = herkes, 0 = kapalı)
  vitals: { sample: 1 },

  // Test/önizleme ortamında true (ya da SEYO_NOINDEX=1): hiçbir sayfa arama motorlarına girmez
  noindex: false,

  // IndexNow anahtarı (8–128 karakter; harf, rakam, tire). Boşsa bildirim kapalıdır
  indexNowKey: '',

  // Oturum çerezinin adı: bu çerezle gelen istekler önbelleğe girmez
  sessionCookie: 'session',
})
