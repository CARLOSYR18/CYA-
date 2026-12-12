export default function AccountLayout({ children }) {
  return (
    <div className="auth-always-light account-layout">
      <div className="account-brand">
        <div className="account-logo">
          <img src="/logo.png" alt="" width="44" height="44" />
          <span>CYA <strong>STORE</strong></span>
        </div>
        <div className="account-copy">
          <p>Gestión empresarial</p>
          <h2>Ventas, compras e inventario en un solo lugar.</h2>
        </div>
      </div>
      <main className="account-main">{children}</main>
    </div>
  )
}
