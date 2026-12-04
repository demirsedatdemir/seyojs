import { Link, Outlet } from 'react-router'

export default function Layout() {
  return (
    <>
      <header className="header">
        <Link to="/" className="logo">
          Sitem
        </Link>
        <nav aria-label="Ana menü">
          <Link to="/notlar">Notlar</Link> · <Link to="/hakkinda">Hakkında</Link>
        </nav>
      </header>
      <main className="main">
        <Outlet />
      </main>
    </>
  )
}
