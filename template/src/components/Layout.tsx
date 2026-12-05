import { Link, Outlet } from 'react-router'

export default function Layout() {
  return (
    <>
      {/* Klavye ve ekran okuyucu kullanıcıları üst menüyü her sayfada baştan geçmek zorunda kalmasın */}
      <a href="#icerik" className="skip-link">
        İçeriğe geç
      </a>
      <header className="header">
        <Link to="/" className="logo">
          Sitem
        </Link>
        <nav aria-label="Ana menü">
          <Link to="/notlar">Notlar</Link> · <Link to="/hakkinda">Hakkında</Link>
        </nav>
      </header>
      <main id="icerik" tabIndex={-1} className="main">
        <Outlet />
      </main>
    </>
  )
}
