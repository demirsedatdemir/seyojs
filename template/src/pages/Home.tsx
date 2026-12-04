import { Link } from 'react-router'

export default function Home() {
  return (
    <>
      <h1>SeyoJs çalışıyor</h1>
      <p>Bu sayfa sunucuda çizildi: kaynağı görüntüleyin, içerik HTML'in içinde.</p>
      <p>
        <Link to="/hakkinda">Hakkında sayfasına git</Link>
      </p>
    </>
  )
}
