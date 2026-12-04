// SeyoJs — Google Merchant Center ürün akışı (RSS 2.0 + g: ad alanı).
// Google Alışveriş'teki ücretsiz listelemeler bu akıştan beslenir.
// Alanlar: support.google.com/merchants/answer/7052112 (Product data specification)
import { escapeHtml } from './head'

export interface MerchantItem {
  id: string | number
  /** En çok 150 karakter */
  title: string
  /** En çok 5000 karakter */
  description: string
  /** Ürün sayfasının tam adresi */
  link: string
  /** Ana görselin tam adresi */
  imageLink: string
  additionalImageLinks?: string[]
  availability: 'in_stock' | 'out_of_stock' | 'preorder' | 'backorder'
  /** İndirim varsa indirimsiz fiyat */
  price: number
  /** İndirimli (geçerli) fiyat */
  salePrice?: number
  /** ISO 4217, ör. TRY */
  currency: string
  condition: 'new' | 'refurbished' | 'used'
  brand?: string
  /** Marka/GTIN/MPN yoksa (antika, el yapımı, tek parça) false verilir */
  identifierExists?: boolean
  /** Sitenin kendi kategori yolu, ör. "Antika > Saat" */
  productType?: string
  shipping?: { country: string; price: number }
}

const money = (value: number, currency: string) => `${value.toFixed(2)} ${currency}`
const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '…')

export function merchantFeed({ title, link, description, items }: { title: string; link: string; description: string; items: MerchantItem[] }) {
  const tag = (name: string, value: string | undefined) => (value === undefined ? '' : `      <${name}>${escapeHtml(value)}</${name}>\n`)
  const entries = items.map(
    (item) =>
      '    <item>\n' +
      tag('g:id', String(item.id)) +
      tag('title', clip(item.title, 150)) +
      tag('description', clip(item.description, 5000)) +
      tag('link', item.link) +
      tag('g:image_link', item.imageLink) +
      (item.additionalImageLinks ?? []).slice(0, 10).map((url) => tag('g:additional_image_link', url)).join('') +
      tag('g:availability', item.availability) +
      tag('g:price', money(item.price, item.currency)) +
      tag('g:sale_price', item.salePrice === undefined ? undefined : money(item.salePrice, item.currency)) +
      tag('g:condition', item.condition) +
      tag('g:brand', item.brand) +
      tag('g:identifier_exists', item.identifierExists === false ? 'no' : undefined) +
      tag('g:product_type', item.productType) +
      (item.shipping
        ? `      <g:shipping>\n        <g:country>${escapeHtml(item.shipping.country)}</g:country>\n        <g:price>${money(item.shipping.price, item.currency)}</g:price>\n      </g:shipping>\n`
        : '') +
      '    </item>\n',
  )
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">\n  <channel>\n' +
    `    <title>${escapeHtml(title)}</title>\n    <link>${escapeHtml(link)}</link>\n    <description>${escapeHtml(description)}</description>\n` +
    entries.join('') +
    '  </channel>\n</rss>\n'
  )
}
