// SeyoJs Vite eklentisi: vite.config dosyasında `plugins: [react(), seyo()]` olarak kullanılır.
// - SeyoJs kaynak (TypeScript) olarak dağıtılır; Vite'ın onu derlemesini sağlar.
// - React'in tek kopya yüklenmesini güvenceye alır.
// - Seyrek değişen kütüphaneleri (React, yönlendirici) ayrı dosyaya böler: uygulama güncellense de
//   ziyaretçinin tarayıcı önbelleğinde kalırlar.
export function seyo() {
  return {
    name: 'seyojs',
    config() {
      return {
        ssr: { noExternal: ['seyojs'] },
        // SeyoJs kaynak olarak derlenir; onun kullandığı kütüphaneler (CommonJS olan React dahil) tarayıcı için
        // önceden paketlenmelidir, yoksa geliştirme sunucusunda "does not provide an export" hatası çıkar
        optimizeDeps: {
          exclude: ['seyojs'],
          include: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client', 'react-router', 'seyojs > web-vitals'],
        },
        resolve: { dedupe: ['react', 'react-dom', 'react-router'] },
        build: {
          rollupOptions: {
            output: {
              manualChunks(id) {
                if (/node_modules\/(react|react-dom|react-router|scheduler)\//.test(id)) return 'react'
              },
            },
          },
        },
      }
    },
  }
}

export default seyo
