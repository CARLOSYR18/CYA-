import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { PGlite } from '@electric-sql/pglite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '../supabase/migrations')

const COMPANY_A = '11111111-1111-4111-8111-111111111111'
const COMPANY_B = '22222222-2222-4222-8222-222222222222'
const USER_ADMIN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const USER_SELLER_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const USER_ADMIN_B = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const CLIENT_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const PROD_BASE_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
const PROD_KIT_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'
const PROD_LAST_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'
const PROD_B = 'ffffffff-ffff-4fff-8fff-fffffffffff1'

async function setAuthUser(db, userId) {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId])
}

async function execMigrationFile(db, filePath) {
  const rawSql = fs.readFileSync(filePath, 'utf8')
    .replace(/create\s+extension\s+if\s+not\s+exists\s+"?pgcrypto"?\s*;/gi, '-- pgcrypto built-in')
  await db.exec(rawSql)
}

describe('create_sale_atomic — PostgreSQL desde cero (todas las migraciones)', () => {
  let db

  beforeAll(async () => {
    db = new PGlite()

    // Bootstrap mínimo de roles/esquema auth de Supabase para correr las migraciones reales desde cero
    await db.exec(`
      do $$
      begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then
          create role anon nologin;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then
          create role authenticated nologin;
        end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then
          create role service_role nologin;
        end if;
      end $$;

      create schema if not exists auth;

      create table if not exists auth.users (
        id uuid primary key,
        email text unique not null,
        raw_user_meta_data jsonb default '{}'::jsonb,
        created_at timestamptz default now()
      );

      create or replace function auth.uid()
      returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;

      create or replace function auth.role()
      returns text language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated')
      $$;
    `)

    // Ejecutar todas las migraciones del repo en orden cronológico
    const files = fs.readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort()

    for (const file of files) {
      await execMigrationFile(db, path.join(migrationsDir, file))
    }

    // Sembrar 2 empresas aisladas, usuarios y catálogo inicial
    await db.exec(`
      insert into auth.users (id, email) values
        ('${USER_ADMIN_A}', 'admin@empresa-a.test'),
        ('${USER_SELLER_A}', 'vendedor@empresa-a.test'),
        ('${USER_ADMIN_B}', 'admin@empresa-b.test');

      insert into public.companies (id, name, plan, active) values
        ('${COMPANY_A}', 'Empresa A', 'pro', true),
        ('${COMPANY_B}', 'Empresa B', 'pro', true);

      insert into public.profiles (id, full_name, email, role, company_id, is_platform_admin, active) values
        ('${USER_ADMIN_A}', 'Admin A', 'admin@empresa-a.test', 'admin', '${COMPANY_A}', false, true),
        ('${USER_SELLER_A}', 'Vendedor A', 'vendedor@empresa-a.test', 'vendedor', '${COMPANY_A}', false, true),
        ('${USER_ADMIN_B}', 'Admin B', 'admin@empresa-b.test', 'admin', '${COMPANY_B}', false, true)
      on conflict (id) do update
        set role = excluded.role,
            company_id = excluded.company_id,
            active = excluded.active;

      insert into public.clients (id, company_id, name) values
        ('${CLIENT_A}', '${COMPANY_A}', 'Cliente Prueba A');

      insert into public.products (id, company_id, sku, name, cost_price, sale_price, stock, is_kit, kit_component_id, kit_quantity) values
        ('${PROD_BASE_A}', '${COMPANY_A}', 'SKU-BASE-A', 'Producto Base A', 10, 25, 10, false, null, 1),
        ('${PROD_KIT_A}', '${COMPANY_A}', 'SKU-KIT-A', 'Combo 2x A', 20, 45, 0, true, '${PROD_BASE_A}', 2),
        ('${PROD_LAST_A}', '${COMPANY_A}', 'SKU-LAST-A', 'Última Unidad A', 5, 15, 1, false, null, 1),
        ('${PROD_B}', '${COMPANY_B}', 'SKU-PROD-B', 'Producto Secreto B', 10, 30, 50, false, null, 1);
    `)
  })

  afterAll(async () => {
    if (db) await db.close()
  })

  it('1. la venta funciona en una instalación limpia (incluyendo combo/kit)', async () => {
    await setAuthUser(db, USER_ADMIN_A)
    const items = [{ product_id: PROD_KIT_A, quantity: 1, unit_price: 45 }]

    const res = await db.query(
      `select public.create_sale_atomic(
        p_client_id => $1::uuid,
        p_status => 'pagado',
        p_items => $2::jsonb,
        p_discount => 0,
        p_payment_method => 'efectivo',
        p_idempotency_key => 'clean-install-kit-1'
      ) as sale`,
      [CLIENT_A, JSON.stringify(items)]
    )

    const sale = res.rows[0].sale
    expect(sale.company_id).toBe(COMPANY_A)
    expect(Number(sale.total)).toBe(45)
    expect(sale.user_id).toBe(USER_ADMIN_A)

    // Combo de 2 unidades debe descontar 2 del producto base (10 -> 8)
    const prodRes = await db.query(`select stock from public.products where id = $1`, [PROD_BASE_A])
    expect(Number(prodRes.rows[0].stock)).toBe(8)

    const movRes = await db.query(
      `select type, quantity, product_id from public.inventory_movements where reference = $1`,
      [sale.id]
    )
    expect(movRes.rows).toHaveLength(1)
    expect(movRes.rows[0].type).toBe('salida')
    expect(Number(movRes.rows[0].quantity)).toBe(2)
  })

  it('2. vender más que el stock falla y no guarda nada', async () => {
    await setAuthUser(db, USER_ADMIN_A)
    const beforeSales = await db.query(`select count(*)::int as c from public.sales where company_id = $1`, [COMPANY_A])
    const beforeStock = await db.query(`select stock from public.products where id = $1`, [PROD_BASE_A])

    const items = [{ product_id: PROD_BASE_A, quantity: 999, unit_price: 25 }]
    await expect(
      db.query(
        `select public.create_sale_atomic(
          p_client_id => $1::uuid,
          p_status => 'pagado',
          p_items => $2::jsonb,
          p_idempotency_key => 'oversell-1'
        )`,
        [CLIENT_A, JSON.stringify(items)]
      )
    ).rejects.toThrow(/Stock insuficiente/i)

    const afterSales = await db.query(`select count(*)::int as c from public.sales where company_id = $1`, [COMPANY_A])
    const afterStock = await db.query(`select stock from public.products where id = $1`, [PROD_BASE_A])
    expect(afterSales.rows[0].c).toBe(beforeSales.rows[0].c)
    expect(Number(afterStock.rows[0].stock)).toBe(Number(beforeStock.rows[0].stock))
  })

  it('3. dos envíos simultáneos con la misma clave por la última unidad crean una sola venta y ambos reciben esa venta', async () => {
    await setAuthUser(db, USER_ADMIN_A)
    const items = [{ product_id: PROD_LAST_A, quantity: 1, unit_price: 15 }]
    const key = 'double-submit-last-unit'

    const [r1, r2] = await Promise.all([
      db.query(
        `select public.create_sale_atomic(
          p_client_id => $1::uuid,
          p_status => 'pagado',
          p_items => $2::jsonb,
          p_idempotency_key => $3
        ) as sale`,
        [CLIENT_A, JSON.stringify(items), key]
      ),
      db.query(
        `select public.create_sale_atomic(
          p_client_id => $1::uuid,
          p_status => 'pagado',
          p_items => $2::jsonb,
          p_idempotency_key => $3
        ) as sale`,
        [CLIENT_A, JSON.stringify(items), key]
      ),
    ])

    expect(r1.rows[0].sale.id).toBe(r2.rows[0].sale.id)

    const salesCount = await db.query(
      `select count(*)::int as c from public.sales where company_id = $1 and idempotency_key = $2`,
      [COMPANY_A, key]
    )
    expect(salesCount.rows[0].c).toBe(1)

    const stockRes = await db.query(`select stock from public.products where id = $1`, [PROD_LAST_A])
    expect(Number(stockRes.rows[0].stock)).toBe(0)
  })

  it('4. la misma clave con datos distintos devuelve error', async () => {
    await setAuthUser(db, USER_ADMIN_A)
    const differentItems = [{ product_id: PROD_BASE_A, quantity: 1, unit_price: 20 }]

    await expect(
      db.query(
        `select public.create_sale_atomic(
          p_client_id => $1::uuid,
          p_status => 'pagado',
          p_items => $2::jsonb,
          p_idempotency_key => 'double-submit-last-unit'
        )`,
        [CLIENT_A, JSON.stringify(differentItems)]
      )
    ).rejects.toThrow(/datos de venta distintos/i)
  })

  it('5. un vendedor puede aplicar descuento y rebajar precio', async () => {
    await setAuthUser(db, USER_SELLER_A)
    const items = [{ product_id: PROD_BASE_A, quantity: 2, unit_price: 20 }] // rebajado de 25 a 20 -> subtotal 40

    const res = await db.query(
      `select public.create_sale_atomic(
        p_client_id => $1::uuid,
        p_status => 'pagado',
        p_items => $2::jsonb,
        p_discount => 5,
        p_idempotency_key => 'seller-discount-1'
      ) as sale`,
      [CLIENT_A, JSON.stringify(items)]
    )

    const sale = res.rows[0].sale
    expect(sale.user_id).toBe(USER_SELLER_A)
    expect(Number(sale.discount)).toBe(5)
    expect(Number(sale.total)).toBe(35)
    expect(Number(sale.items[0].unit_price)).toBe(20)
  })

  it('6. un descuento mayor al subtotal falla', async () => {
    await setAuthUser(db, USER_SELLER_A)
    const items = [{ product_id: PROD_BASE_A, quantity: 1, unit_price: 25 }]

    await expect(
      db.query(
        `select public.create_sale_atomic(
          p_client_id => $1::uuid,
          p_status => 'pagado',
          p_items => $2::jsonb,
          p_discount => 30,
          p_idempotency_key => 'excessive-discount-1'
        )`,
        [CLIENT_A, JSON.stringify(items)]
      )
    ).rejects.toThrow(/superar el subtotal/i)
  })

  it('7. no se pueden vender productos de otra empresa', async () => {
    await setAuthUser(db, USER_ADMIN_A)
    const items = [{ product_id: PROD_B, quantity: 1, unit_price: 30 }]

    await expect(
      db.query(
        `select public.create_sale_atomic(
          p_client_id => $1::uuid,
          p_status => 'pagado',
          p_items => $2::jsonb,
          p_idempotency_key => 'cross-tenant-1'
        )`,
        [CLIENT_A, JSON.stringify(items)]
      )
    ).rejects.toThrow(/no pertenece a tu empresa/i)
  })
})
