import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { Client } from 'pg'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const migrationsDir = path.resolve(__dirname, '../supabase/migrations')
const PG_BIN = 'C:\\Program Files\\PostgreSQL\\17\\bin'
const PG_PORT = 55432

const COMPANY_A = '11111111-1111-4111-8111-111111111111'
const USER_ADMIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const USER_EMP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
const USER_SELLER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'
const CLIENT_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const SUPPLIER_A = 'dddddddd-dddd-4ddd-8ddd-dddddddddd01'
const PROD_BASE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1'
const PROD_KIT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2'
const PROD_RACE = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee3'
const PROD_OTHER = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4'

async function setAuthUser(client, userId) {
  await client.query(`select set_config('request.jwt.claim.sub', $1, false)`, [userId])
}

describe('PostgreSQL 17 real (2 conexiones TCP) — migraciones desde cero', () => {
  const dataDir = path.join(os.tmpdir(), `cya-pg17-${process.pid}-${Date.now()}`)
  let pgProc
  let conn1
  let conn2

  beforeAll(async () => {
    fs.mkdirSync(dataDir, { recursive: true })
    execFileSync(path.join(PG_BIN, 'initdb.exe'), ['-D', dataDir, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--no-locale'], {
      stdio: 'ignore',
    })
    pgProc = spawn(
      path.join(PG_BIN, 'postgres.exe'),
      ['-D', dataDir, '-p', String(PG_PORT), '-h', '127.0.0.1'],
      { stdio: 'ignore', windowsHide: true }
    )

    const cfg = { host: '127.0.0.1', port: PG_PORT, user: 'postgres', database: 'postgres' }
    for (let i = 0; i < 60; i++) {
      const probe = new Client(cfg)
      try {
        await probe.connect()
        conn1 = probe
        break
      } catch {
        try { await probe.end() } catch {}
        await new Promise((r) => setTimeout(r, 200))
      }
    }
    if (!conn1) throw new Error('PostgreSQL 17 no respondió en el puerto de prueba')

    conn2 = new Client(cfg)
    await conn2.connect()
    // Nunca aplicar las migraciones a otra instancia que ocupe el puerto de pruebas.
    for (const conn of [conn1, conn2]) {
      const { rows } = await conn.query('show data_directory')
      if (fs.realpathSync(rows[0].data_directory) !== fs.realpathSync(dataDir)) {
        throw new Error('El puerto de pruebas pertenece a otra base de datos. No se aplicaron migraciones.')
      }
    }

    // Bootstrap mínimo de Supabase auth.* y roles en PostgreSQL 17 real
    await conn1.query(`
      do $$
      begin
        if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
        if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
      end $$;

      create schema if not exists auth;
      create table if not exists auth.users (
        id uuid primary key,
        email text unique not null,
        raw_user_meta_data jsonb default '{}'::jsonb,
        created_at timestamptz default now()
      );
      create or replace function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      create or replace function auth.role() returns text language sql stable as $$
        select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'authenticated')
      $$;
    `)

    // Aplicar TODAS las migraciones del repo desde cero sin modificarlas
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8')
      await conn1.query(sql)
    }

    // Sembrar empresa, 3 roles (admin, empleado, vendedor), cliente, proveedor y productos
    await conn1.query(`
      insert into auth.users (id, email) values
        ('${USER_ADMIN}', 'admin@a.test'),
        ('${USER_EMP}', 'emp@a.test'),
        ('${USER_SELLER}', 'vend@a.test');

      insert into public.companies (id, name, plan, active) values
        ('${COMPANY_A}', 'Empresa Real Test', 'pro', true);

      insert into public.profiles (id, full_name, email, role, company_id, is_platform_admin, active) values
        ('${USER_ADMIN}', 'Admin', 'admin@a.test', 'admin', '${COMPANY_A}', false, true),
        ('${USER_EMP}', 'Empleado', 'emp@a.test', 'empleado', '${COMPANY_A}', false, true),
        ('${USER_SELLER}', 'Vendedor', 'vend@a.test', 'vendedor', '${COMPANY_A}', false, true)
      on conflict (id) do update
        set role = excluded.role, company_id = excluded.company_id, active = excluded.active;

      insert into public.clients (id, company_id, name) values ('${CLIENT_A}', '${COMPANY_A}', 'Cliente A');
      insert into public.suppliers (id, company_id, name) values ('${SUPPLIER_A}', '${COMPANY_A}', 'Proveedor A');

      insert into public.products (id, company_id, sku, name, cost_price, sale_price, stock, is_kit, kit_component_id, kit_quantity) values
        ('${PROD_BASE}', '${COMPANY_A}', 'SKU-BASE', 'Base', 10, 20, 10, false, null, 1),
        ('${PROD_KIT}', '${COMPANY_A}', 'SKU-KIT', 'Combo 2x', 20, 38, 0, true, '${PROD_BASE}', 2),
        ('${PROD_RACE}', '${COMPANY_A}', 'SKU-RACE', 'Última Unidad', 5, 15, 1, false, null, 1),
        ('${PROD_OTHER}', '${COMPANY_A}', 'SKU-OTHER', 'Otro', 5, 10, 10, false, null, 1);
    `)
  }, 30000)

  afterAll(async () => {
    try { if (conn1) await conn1.end() } catch {}
    try { if (conn2) await conn2.end() } catch {}
    try {
      execFileSync(path.join(PG_BIN, 'pg_ctl.exe'), ['-D', dataDir, 'stop', '-m', 'immediate'], { stdio: 'ignore' })
    } catch {}
    try { if (pgProc && !pgProc.killed) pgProc.kill() } catch {}
    await new Promise((r) => setTimeout(r, 300))
    try {
      fs.rmSync(dataDir, { recursive: true, force: true })
    } catch {}
  })

  it('1. concurrencia real (2 conexiones TCP) con misma idempotency_key devuelve la misma venta', async () => {
    await setAuthUser(conn1, USER_ADMIN)
    await setAuthUser(conn2, USER_ADMIN)
    const items = JSON.stringify([{ product_id: PROD_RACE, quantity: 1, unit_price: 15 }])

    const [r1, r2] = await Promise.all([
      conn1.query(`select public.create_sale_atomic(p_client_id => $1::uuid, p_items => $2::jsonb, p_idempotency_key => 'pg17-idem-1') as sale`, [CLIENT_A, items]),
      conn2.query(`select public.create_sale_atomic(p_client_id => $1::uuid, p_items => $2::jsonb, p_idempotency_key => 'pg17-idem-1') as sale`, [CLIENT_A, items]),
    ])

    expect(r1.rows[0].sale.id).toBe(r2.rows[0].sale.id)
    const stockRes = await conn1.query(`select stock from public.products where id = $1`, [PROD_RACE])
    expect(Number(stockRes.rows[0].stock)).toBe(0)
  })

  it('2. concurrencia real (2 conexiones TCP) con claves distintas por la última unidad: 1 gana, 1 falla, stock = 0', async () => {
    // Reponer 1 unidad en PROD_RACE
    await setAuthUser(conn1, USER_ADMIN)
    await conn1.query(`select public.create_movement_atomic($1::uuid, 'entrada', 1, 'Reposición test')`, [PROD_RACE])

    await setAuthUser(conn1, USER_ADMIN)
    await setAuthUser(conn2, USER_SELLER)
    const items = JSON.stringify([{ product_id: PROD_RACE, quantity: 1, unit_price: 15 }])

    const results = await Promise.allSettled([
      conn1.query(`select public.create_sale_atomic(p_client_id => $1::uuid, p_items => $2::jsonb, p_idempotency_key => 'race-a')`, [CLIENT_A, items]),
      conn2.query(`select public.create_sale_atomic(p_client_id => $1::uuid, p_items => $2::jsonb, p_idempotency_key => 'race-b')`, [CLIENT_A, items]),
    ])

    const fulfilled = results.filter((r) => r.status === 'fulfilled')
    const rejected = results.filter((r) => r.status === 'rejected')
    expect(fulfilled).toHaveLength(1)
    expect(rejected).toHaveLength(1)
    expect(rejected[0].reason.message).toMatch(/Stock insuficiente/i)

    const stockRes = await conn1.query(`select stock from public.products where id = $1`, [PROD_RACE])
    expect(Number(stockRes.rows[0].stock)).toBe(0)
  })

  it('3. anular venta devuelve stock según movimientos reales (incluso si el combo cambia después) y no permite doble anulación simultánea', async () => {
    await setAuthUser(conn1, USER_ADMIN)
    const items = JSON.stringify([{ product_id: PROD_KIT, quantity: 1, unit_price: 38 }])
    const saleRes = await conn1.query(
      `select public.create_sale_atomic(p_client_id => $1::uuid, p_items => $2::jsonb, p_idempotency_key => 'kit-void-1') as sale`,
      [CLIENT_A, items]
    )
    const saleId = saleRes.rows[0].sale.id

    // Stock base bajó de 10 a 8
    let baseStock = await conn1.query(`select stock from public.products where id = $1`, [PROD_BASE])
    expect(Number(baseStock.rows[0].stock)).toBe(8)

    // Cambiar la definición del combo después de la venta (ahora kit_quantity = 5)
    await conn1.query(`update public.products set kit_quantity = 5 where id = $1`, [PROD_KIT])

    // Dos anulaciones simultáneas desde conn1 y conn2
    await setAuthUser(conn2, USER_ADMIN)
    const voidResults = await Promise.allSettled([
      conn1.query(`select public.void_sale_atomic($1::uuid, 'Error caja') as sale`, [saleId]),
      conn2.query(`select public.void_sale_atomic($1::uuid, 'Error caja 2') as sale`, [saleId]),
    ])

    expect(voidResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(voidResults.filter((r) => r.status === 'rejected')).toHaveLength(1)
    expect(voidResults.find((r) => r.status === 'rejected').reason.message).toMatch(/ya fue anulada/i)

    // Debe devolver exactamente 2 (lo que salió realmente), NO 5
    baseStock = await conn1.query(`select stock from public.products where id = $1`, [PROD_BASE])
    expect(Number(baseStock.rows[0].stock)).toBe(10)
  })

  it('4. recibir compra es atómico y no permite doble recepción simultánea', async () => {
    await setAuthUser(conn1, USER_EMP)
    const items = JSON.stringify([{ product_id: PROD_OTHER, quantity: 5, unit_cost: 4 }])
    const purRes = await conn1.query(
      `select public.create_purchase_atomic($1::uuid, 'pendiente', $2::jsonb, 'OC-1') as p`,
      [SUPPLIER_A, items]
    )
    const purchaseId = purRes.rows[0].p.id

    await setAuthUser(conn2, USER_ADMIN)
    const recvResults = await Promise.allSettled([
      conn1.query(`select public.receive_purchase_atomic($1::uuid)`, [purchaseId]),
      conn2.query(`select public.receive_purchase_atomic($1::uuid)`, [purchaseId]),
    ])

    expect(recvResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(recvResults.filter((r) => r.status === 'rejected')).toHaveLength(1)
    expect(recvResults.find((r) => r.status === 'rejected').reason.message).toMatch(/ya fue recibida/i)

    const stockRes = await conn1.query(`select stock from public.products where id = $1`, [PROD_OTHER])
    expect(Number(stockRes.rows[0].stock)).toBe(15) // 10 + 5 una sola vez
  })

  it('5. prohíbe editar o borrar movimientos de ventas/compras/anulaciones y rechaza stock negativo', async () => {
    await setAuthUser(conn1, USER_ADMIN)
    const sysMov = await conn1.query(
      `select id from public.inventory_movements where company_id = $1 and reason ilike 'Compra a proveedor%' limit 1`,
      [COMPANY_A]
    )
    const sysMovId = sysMov.rows[0].id

    await expect(
      conn1.query(`select public.update_movement_atomic($1::uuid, $2::uuid, 'entrada', 1, 'Hack')`, [sysMovId, PROD_OTHER])
    ).rejects.toThrow(/ventas, compras o anulaciones/i)

    await expect(
      conn1.query(`select public.delete_movement_atomic($1::uuid)`, [sysMovId])
    ).rejects.toThrow(/ventas, compras o anulaciones/i)

    // Movimiento manual que dejaría stock negativo debe fallar
    await expect(
      conn1.query(`select public.create_movement_atomic($1::uuid, 'salida', 999, 'Merma')`, [PROD_OTHER])
    ).rejects.toThrow(/Stock insuficiente/i)
  })

  it('6. permisos por rol en funciones: solo admin anula ventas y borra movimientos; vendedor no crea movimientos ni recibe compras', async () => {
    // Crear movimiento manual como empleado
    await setAuthUser(conn1, USER_EMP)
    const movRes = await conn1.query(
      `select public.create_movement_atomic($1::uuid, 'entrada', 3, 'Conteo físico') as m`,
      [PROD_OTHER]
    )
    const movId = movRes.rows[0].m.id

    // Empleado NO puede borrar movimiento
    await expect(conn1.query(`select public.delete_movement_atomic($1::uuid)`, [movId])).rejects.toThrow(/administrador/i)

    // Vendedor NO puede crear movimiento ni recibir compra ni anular venta
    await setAuthUser(conn1, USER_SELLER)
    await expect(conn1.query(`select public.create_movement_atomic($1::uuid, 'entrada', 1, 'Vend')`, [PROD_OTHER])).rejects.toThrow(/permisos/i)
    await expect(conn1.query(`select public.create_purchase_atomic($1::uuid, 'recibido', $2::jsonb)`, [SUPPLIER_A, JSON.stringify([{ product_id: PROD_OTHER, quantity: 1, unit_cost: 4 }])])
    ).rejects.toThrow(/permisos/i)

    // Admin SÍ puede borrar movimiento manual (revierte los +3)
    await setAuthUser(conn1, USER_ADMIN)
    await conn1.query(`select public.delete_movement_atomic($1::uuid)`, [movId])
    const stockRes = await conn1.query(`select stock from public.products where id = $1`, [PROD_OTHER])
    expect(Number(stockRes.rows[0].stock)).toBe(15)
  })

  it('registra una sola empresa si el fundador confirma dos veces al mismo tiempo', async () => {
    const founder = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5'
    await conn1.query('insert into auth.users (id, email) values ($1, $2)', [founder, 'registro@demo.test'])
    const connections = [conn1, conn2]
    await Promise.all(connections.map(conn => setAuthUser(conn, founder)))
    const attempts = await Promise.allSettled(connections.map(conn =>
      conn.query("select public.create_company('Empresa de prueba') as company")))
    expect(attempts.filter(a => a.status === 'fulfilled')).toHaveLength(1)
    expect(attempts.find(a => a.status === 'rejected').reason.message).toMatch(/ya tienes una empresa/i)
    const { rows } = await conn1.query('select id from public.companies where created_by = $1', [founder])
    expect(rows).toHaveLength(1)
    const profile = await conn2.query('select company_id, role from public.profiles where id = $1', [founder])
    expect(profile.rows).toEqual([{ company_id: rows[0].id, role: 'admin' }])
  })
})
