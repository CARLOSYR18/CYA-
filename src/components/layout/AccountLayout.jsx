export default function AccountLayout({ children }) {
  return (
    <div className="auth-always-light account-layout">
      <div className="account-brand">
        <div className="account-logo">
          <svg width="40" height="44" viewBox="0 0 40 44" aria-hidden="true">
            <path fill="#93ffdf" d="M2 10 20 0l18 10-18 10z" />
            <path fill="#49e6ba" d="m0 13 18 10v20L0 33z" />
            <path fill="#17b598" d="m22 23 18-10v8l-11 6v5l11-6v7L22 43z" />
          </svg>
          <span>CYA <strong>STORE</strong></span>
        </div>
        <div className="account-copy">
          <h2>Ventas, compras e inventario en un solo lugar.</h2>
        </div>
      </div>
      <main className="account-main">{children}</main>
    </div>
  )
}
