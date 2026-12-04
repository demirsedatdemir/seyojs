import { describe, expect, it } from 'vitest'
import { merchantFeed } from '../runtime/merchant'

const item = { id: 8, title: 'Gümüş & Saat', description: 'Açıklama', link: 'https://s.com/urun/x-8', imageLink: 'https://s.com/8.webp', availability: 'in_stock' as const, price: 52000, salePrice: 46000, currency: 'TRY', condition: 'used' as const, identifierExists: false, shipping: { country: 'TR', price: 0 } }

describe('merchantFeed', () => {
  const xml = merchantFeed({ title: 'Site', link: 'https://s.com/', description: 'd', items: [item] })

  it('Google ad alanıyla RSS 2.0 üretir', () => {
    expect(xml).toContain('<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">')
    expect(xml).toContain('<g:id>8</g:id>')
  })

  it('fiyatı iki ondalık ve para birimiyle, indirimi ayrı alanda yazar', () => {
    expect(xml).toContain('<g:price>52000.00 TRY</g:price>')
    expect(xml).toContain('<g:sale_price>46000.00 TRY</g:sale_price>')
    expect(xml).toContain('<g:price>0.00 TRY</g:price>')
  })

  it('özel karakterleri kaçırır ve markasız ürünü işaretler', () => {
    expect(xml).toContain('<title>Gümüş &amp; Saat</title>')
    expect(xml).toContain('<g:identifier_exists>no</g:identifier_exists>')
    expect(xml).not.toContain('g:brand')
  })
})
