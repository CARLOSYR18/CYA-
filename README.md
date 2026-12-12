# Almacén — Sistema de Gestión de Inventario

Sistema tipo ERP/CRM para una sola empresa: inventario, ventas, compras,
clientes, proveedores y usuarios con roles, con login.

Funciona **ahora mismo en modo demo** (datos guardados en el navegador) y
está preparado para conectarse a **Supabase** sin reescribir código: solo
hay que pegar dos credenciales en un archivo `.env`.

## 1. Instalar y correr en modo demo

```bash
npm install
npm run dev
```

Abre `http://localhost:5173`. Verás un aviso "Modo demo — datos locales"
en la parte superior. Usuarios de prueba:

| Rol          | Correo               | Contraseña     |
|--------------|-----------------------|----------------|
| Administrador| [email protected] | admin123       |
| Empleado     | [email protected] | empleado123    |

En este modo, todo se guarda en `localStorage`: no hay backend real, así
que los datos son solo de este navegador. Es ideal para probar el sistema
o hacer una demo antes de conectar Supabase.

## 2. Conectar Supabase (cuando estés listo)

1. Crea un proyecto en [supabase.com](https://supabase.com).
2. Para una instalación nueva, ejecuta en **SQL Editor** los archivos SQL de
   [supabase/migrations](./supabase/migrations) en orden por nombre de archivo
   (primero el sufijo con guion bajo y luego el sufijo b del mismo día).
   Sigue la lista de [supabase/schema.sql](./supabase/schema.sql). En una base ya
   instalada aplica únicamente las migraciones pendientes.
3. Ve a **Authentication → Providers** y confirma que "Email" esté
   habilitado.
4. Copia tu **Project URL** y **anon public key** desde
   **Settings → API**.
5. Crea un archivo `.env` en la raíz del proyecto (puedes copiar
   `.env.example`) y pega tus credenciales:
   ```
   VITE_SUPABASE_URL=https://tuproyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu-anon-key
   ```
6. Reinicia `npm run dev`. El aviso de "modo demo" desaparecerá y la app
   empezará a leer/escribir directamente en tu base de datos de Supabase,
   con inicio de sesión en Supabase Auth.
7. Regístrate desde el ERP y completa la ficha de tu empresa. El fundador recibe
   el rol de administrador de esa empresa. Para compartir su catálogo y operaciones
   con un colaborador, créalo desde **Usuarios** dentro de la empresa correspondiente.

### Actualización de empresas existentes

Antes de publicar, verifica el historial de migraciones y conserva una copia de la base.
Si ya aplicaste las migraciones hasta el 3 de diciembre de 2026, ejecuta en orden
[notas de contactos](./supabase/migrations/20261212_01_contact_notes.sql) y
[pertenencia y correo de empresa](./supabase/migrations/20261212_02_company_membership.sql).
La migración de asignación automática del 22 de noviembre se retiró.

Usa el [informe de revisión de empresas](./supabase/check_company_data.sql) en el SQL
Editor con visibilidad de todas las empresas. La primera consulta lista los perfiles y
sus empresas. Contrástala con el padrón autorizado, incluidos administradores y
colaboradores. La segunda lista referencias comerciales inconsistentes. Si el editor
solo muestra el último resultado, ejecuta cada consulta por separado. El informe
es de solo lectura. Las asociaciones históricas requieren confirmación del negocio
y la migración las conserva.

En esta versión los cierres de caja siguen siendo locales al navegador y a la empresa.
Los cierres antiguos sin identificador permanecen en el almacenamiento original.
Antes de retomar caja, confirma el último cierre de cada empresa. Revisa también los
QR de cobro en Configuración porque se dejaron de utilizar las claves compartidas.

No necesitas tocar ningún componente ni página: todos los módulos usan
`src/services/*.js`, que detectan automáticamente si Supabase está
configurado (`src/lib/supabaseClient.js`) y cambian de fuente de datos.

## 3. Estructura del proyecto

```
src/
  lib/
    supabaseClient.js     # cliente Supabase + detección de configuración
    localDb.js             # "base de datos" local (localStorage) para el modo demo
  data/seed.js              # datos de ejemplo para el modo demo
  context/AuthContext.jsx   # login/logout, sesión, real (Supabase) o mock
  services/                 # una función por módulo: products, sales, purchases...
  components/
    layout/                 # Sidebar, Topbar, AppLayout, ProtectedRoute
    ui/                     # Modal, badges, estados vacíos
  pages/                    # una página por módulo del menú
supabase/schema.sql         # Orden de instalación de las migraciones
```

## 4. Módulos incluidos

- **Login** con control de acceso por sesión.
- **Panel**: valor de inventario, ventas del mes, alertas de stock bajo,
  productos más vendidos y stock por categoría (gráficas).
- **Productos**: catálogo con SKU, categoría, proveedor, precios y stock.
- **Categorías** de productos.
- **Movimientos de inventario**: entradas y salidas manuales, con
  historial completo.
- **Ventas**: factura con múltiples productos, valida stock disponible y
  descuenta inventario automáticamente.
- **Compras**: órdenes de compra a proveedores; al marcarlas como
  "recibido" se ingresa el stock automáticamente.
- **Clientes** (CRM básico) y **Proveedores**.
- **Usuarios y roles** (solo visible para administradores): alta de
  usuarios, rol admin/empleado, activar o desactivar acceso.

## 5. Notas de seguridad

- En modo demo, las contraseñas se guardan sin cifrar en `localStorage`
  — es solo para pruebas locales, nunca lo uses en producción.
- En cuanto conectas Supabase, la autenticación pasa a usar
  **Supabase Auth** (contraseñas hasheadas, sesiones con JWT), y las
  políticas RLS del `schema.sql` restringen el acceso a usuarios con
  sesión iniciada.
