#!/usr/bin/env node
// SeyoJs komutları: init (yeni proje), dev (geliştirme), build (derleme), start (yayın sunucusu),
// check (SEO denetimi), indexnow (arama motorlarına bildirim)
import { start } from './server.js'

const [command = 'dev', ...rest] = process.argv.slice(2)
const flag = (name) => {
  const i = rest.indexOf(`--${name}`)
  return i >= 0 ? rest[i + 1] : undefined
}
const port = Number(flag('port')) || undefined

if (command === 'init') {
  // Bulunulan klasöre başlangıç projesini kurar; var olan dosyaların üzerine yazmaz
  const { cpSync, existsSync, readdirSync, readFileSync, writeFileSync } = await import('node:fs')
  const { basename, dirname, join } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const template = join(dirname(fileURLToPath(import.meta.url)), '../template')
  const target = process.cwd()
  const created = []
  const walk = (dir, rel = '') => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const from = join(dir, entry.name)
      // Paket yöneticisi (npm kayıt biçimi), paketlerde .gitignore dosyasını taşımaz: şablonda "gitignore" adıyla durur
      const to = join(rel, entry.name === 'gitignore' ? '.gitignore' : entry.name)
      if (entry.isDirectory()) walk(from, to)
      else if (!existsSync(join(target, to))) {
        cpSync(from, join(target, to), { recursive: true })
        created.push(to)
      }
    }
  }
  walk(template)
  // Claude için beceri: projede çalışan yapay zekâ SeyoJs'in kurallarını buradan öğrenir
  walk(join(template, '../skills'), join('.claude', 'skills'))
  if (created.includes('package.json')) {
    const file = join(target, 'package.json')
    const name = basename(target).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'site'
    writeFileSync(file, readFileSync(file, 'utf8').replace('"name": "seyo-site"', `"name": "${name}"`))
  }
  console.log(created.length ? `SeyoJs: ${created.length} dosya oluşturuldu\n  ${created.join('\n  ')}\n\nSırada:\n  bun install\n  bun run dev` : 'SeyoJs: bütün dosyalar zaten var, hiçbir şey değiştirilmedi')
} else if (command === 'skill') {
  // Claude becerisini projeye kurar ya da günceller (.claude/skills/seyojs)
  const { cpSync } = await import('node:fs')
  const { dirname, join } = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const target = join(process.cwd(), '.claude/skills/seyojs')
  cpSync(join(dirname(fileURLToPath(import.meta.url)), '../skills/seyojs'), target, { recursive: true })
  console.log(`SeyoJs becerisi kuruldu: ${target}`)
} else if (command === 'dev') {
  await start({ dev: true, port })
} else if (command === 'start') {
  process.env.NODE_ENV ??= 'production'
  await start({ port })
} else if (command === 'build') {
  process.env.NODE_ENV = 'production'
  const { build } = await import('vite')
  const { loadConfig } = await import('./config.js')
  const { srcDir } = await loadConfig(process.cwd())
  // 1) Tarayıcı paketi (+ hangi sayfanın hangi dosyaları istediğini söyleyen manifest)
  await build({ build: { outDir: 'dist/client', manifest: true, rollupOptions: { input: `${srcDir}/entry-client.tsx` } } })
  // 2) Sunucu paketi
  await build({ build: { outDir: 'dist/server', ssr: `${srcDir}/entry-server.tsx`, copyPublicDir: false } })
} else if (command === 'check') {
  // Derlenmiş siteyi sunucudaki hâliyle gezer; hata varsa 1 ile çıkar (yayın hattını durdurur)
  process.env.NODE_ENV ??= 'production'
  const { existsSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { pathToFileURL } = await import('node:url')
  const { loadConfig } = await import('./config.js')
  const { auditSite, printReport } = await import('./check.js')
  const entry = join(process.cwd(), 'dist/server/entry-server.js')
  if (!existsSync(entry)) {
    console.error('Önce derleyin: seyo build')
    process.exit(1)
  }
  const config = await loadConfig(process.cwd())
  const app = (await import(pathToFileURL(entry).href)).default
  const result = await auditSite(app, { origin: config.siteUrl || 'http://localhost:3000' })
  if (config.noindex) console.warn('\n  !  noindex açık (seyo.config.js ya da SEYO_NOINDEX): bu ayarla yayına çıkan site arama motorlarından düşer.')
  process.exit(printReport(result, config) ? 1 : 0)
} else if (command === 'indexnow') {
  // Adresleri IndexNow ile arama motorlarına bildirir. Adres verilmezse sitemap'teki bütün adresler gönderilir
  process.env.NODE_ENV ??= 'production'
  const { existsSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { pathToFileURL } = await import('node:url')
  const { loadConfig } = await import('./config.js')
  const { submitIndexNow } = await import('./indexnow.js')
  const config = await loadConfig(process.cwd())
  let urls = rest.filter((arg) => !arg.startsWith('-'))
  if (!urls.length) {
    const entry = join(process.cwd(), 'dist/server/entry-server.js')
    if (!existsSync(entry)) {
      console.error('Önce derleyin: seyo build')
      process.exit(1)
    }
    const app = (await import(pathToFileURL(entry).href)).default
    const locs = (xml) => [...(xml ?? '').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replaceAll('&amp;', '&'))
    const root = await app.sitemap(config.siteUrl)
    urls = root.includes('<sitemapindex') ? (await Promise.all(locs(root).map((_, i) => app.sitemap(config.siteUrl, i + 1)))).flatMap(locs) : locs(root)
  }
  try {
    const result = await submitIndexNow({ siteUrl: config.siteUrl, key: config.indexNowKey, urls })
    console.log(result.ok ? `IndexNow: ${result.submitted} adres bildirildi` : `IndexNow isteği reddetti (durum ${result.status})`)
    process.exit(result.ok ? 0 : 1)
  } catch (error) {
    console.error(error.message)
    process.exit(1)
  }
} else {
  console.error(`Bilinmeyen komut: ${command}\nKullanım: seyo init | skill | dev | build | start [--port 3000] | check | indexnow [adres…]`)
  process.exit(1)
}
