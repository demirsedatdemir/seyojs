// Veri kaynağı. Gerçek projede burada arka uç çağrılır:
//   const response = await fetch(`${process.env.API_URL}/notes`)
//   return (await response.json()) as Note[]
// Bu işlevler yalnızca sunucuda (veri yükleyicilerden) çağrılır.

export interface Note {
  id: number
  title: string
}

export async function listNotes(): Promise<Note[]> {
  return [
    { id: 1, title: 'Bu liste sunucuda yüklendi ve HTML ile birlikte geldi.' },
    { id: 2, title: 'Sayfalar arası geçişte tarayıcı yalnızca veriyi ister.' },
  ]
}
