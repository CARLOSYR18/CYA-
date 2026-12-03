-- ============================================================================
-- CYA ERP — MIGRACIÓN 01: VENTA ATÓMICA (create_sale_atomic) + IDEMPOTENCIA
-- ============================================================================
begin;

-- 1. Columnas de productos (combos/kits) y empresa que existen en producción y faltaban en migraciones base
alter table public.products add column if not exists is_kit boolean not null default false;
alter table public.products add column if not exists kit_component_id uuid references public.products(id) on delete set null;
alter table public.products add column if not exists kit_quantity numeric not null default 1;

alter table public.companies add column if not exists created_by uuid default auth.uid();
alter table public.companies add column if not exists currency text default 'S/';
alter table public.companies add column if not exists footer_message text;
alter table public.companies add column if not exists payment_methods jsonb default '{}'::jsonb;
alter table public.companies add column if not exists yape_holder text;
alter table public.companies add column if not exists yape_phone text;
alter table public.companies add column if not exists yape_qr text;
alter table public.companies add column if not exists plin_holder text;
alter table public.companies add column if not exists plin_phone text;
alter table public.companies add column if not exists plin_qr text;

-- 2. Columnas necesarias en public.sales (descuento, vencimiento, idempotencia y metadatos de comprobante)
alter table public.sales add column if not exists discount numeric(12,2) not null default 0;
alter table public.sales add column if not exists due_date date;
alter table public.sales add column if not exists idempotency_key text;
alter table public.sales add column if not exists receipt_type text default 'boleta';
alter table public.sales add column if not exists serie text;
alter table public.sales add column if not exists seller_name text;
alter table public.sales add column if not exists order_type text;

create unique index if not exists sales_company_idempotency_uq
  on public.sales (company_id, idempotency_key)
  where idempotency_key is not null;

-- 3. RPC atómica para registrar venta + movimientos + descuento de stock (+ conversión de cotización)
create or replace function public.create_sale_atomic(
  p_client_id uuid default null,
  p_status text default 'pagado',
  p_items jsonb default '[]'::jsonb,
  p_discount numeric default 0,
  p_payment_method text default 'efectivo',
  p_due_date date default null,
  p_notes text default null,
  p_receipt_type text default 'boleta',
  p_serie text default null,
  p_seller_name text default null,
  p_order_type text default null,
  p_idempotency_key text default null,
  p_quote_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_company_id uuid := public.current_company_id();
  v_role text;
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_existing_sale public.sales%rowtype;
  v_quote public.quotes%rowtype;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_target_prod public.products%rowtype;
  v_item_pid uuid;
  v_item_qty numeric;
  v_item_price numeric;
  v_subtotal numeric := 0;
  v_discount numeric := coalesce(p_discount, 0);
  v_total numeric := 0;
  v_sale public.sales%rowtype;
  v_req record;
  v_locked public.products%rowtype;
begin
  -- Validar sesión y empresa activa
  if v_user_id is null then
    raise exception 'No autenticado.' using errcode = '42501';
  end if;

  if v_company_id is null then
    raise exception 'No tienes una empresa activa asignada o tu cuenta está inactiva.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is null or v_role not in ('admin', 'empleado', 'vendedor') then
    raise exception 'No tienes permisos para registrar ventas en esta empresa.' using errcode = '42501';
  end if;

  -- Validar descuento no negativo
  if v_discount < 0 then
    raise exception 'El descuento no puede ser negativo.';
  end if;

  -- Validar estado permitido para nueva venta
  if p_status not in ('pagado', 'pendiente') then
    raise exception 'Estado de venta inválido: %', p_status;
  end if;

  -- Validar ítems
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La venta necesita al menos un producto.';
  end if;

  -- Serializar llamadas concurrentes con la misma (company_id, idempotency_key)
  if v_idem is not null then
    perform pg_advisory_xact_lock(hashtextextended(v_company_id::text || ':' || v_idem, 0));

    select * into v_existing_sale
    from public.sales
    where company_id = v_company_id and idempotency_key = v_idem
    limit 1;

    if found then
      -- Si los datos clave difieren, no devolver la venta anterior en silencio
      if (v_existing_sale.client_id is distinct from p_client_id)
         or (v_existing_sale.status is distinct from p_status)
         or (coalesce(v_existing_sale.discount, 0) <> v_discount)
         or (coalesce(v_existing_sale.items, '[]'::jsonb) <> coalesce(p_items, '[]'::jsonb)) then
        raise exception 'Esta clave de idempotencia ya fue usada con datos de venta distintos. Revisa la lista de ventas antes de volver a emitir.';
      end if;

      return to_jsonb(v_existing_sale);
    end if;
  end if;

  -- Validar cliente perteneciente a la empresa
  if p_client_id is not null then
    if not exists (
      select 1 from public.clients
      where id = p_client_id and company_id = v_company_id
    ) then
      raise exception 'El cliente seleccionado no pertenece a tu empresa.' using errcode = '42501';
    end if;
  end if;

  -- Si proviene de cotización, bloquearla y verificar que no haya sido convertida antes
  if p_quote_id is not null then
    select * into v_quote
    from public.quotes
    where id = p_quote_id and company_id = v_company_id
    for update;

    if not found then
      raise exception 'Cotización no encontrada en tu empresa.';
    end if;

    if v_quote.status = 'convertida' then
      if v_quote.converted_sale_id is not null then
        select * into v_existing_sale
        from public.sales
        where id = v_quote.converted_sale_id and company_id = v_company_id;
        if found then
          return to_jsonb(v_existing_sale);
        end if;
      end if;
      raise exception 'Esta cotización ya fue convertida en venta.';
    end if;
  end if;

  -- Tabla temporal en la transacción para acumular consumo físico por producto (incluyendo combos/kits)
  create temp table if not exists _sale_stock_req (
    product_id uuid primary key,
    qty numeric not null
  ) on commit drop;
  truncate table _sale_stock_req;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    begin
      v_item_pid := (v_item->>'product_id')::uuid;
    exception when others then
      raise exception 'Producto inválido en el detalle de venta.';
    end;

    v_item_qty := coalesce((v_item->>'quantity')::numeric, 0);
    if v_item_qty <= 0 then
      raise exception 'Todas las cantidades de venta deben ser mayores a 0.';
    end if;

    select * into v_prod
    from public.products
    where id = v_item_pid and company_id = v_company_id;

    if not found then
      raise exception 'Uno de los productos no existe o no pertenece a tu empresa.' using errcode = '42501';
    end if;

    -- Precio aplicado (admin, empleado y vendedor pueden ajustar precio, pero nunca negativo)
    v_item_price := coalesce((v_item->>'unit_price')::numeric, (v_item->>'price')::numeric, v_prod.sale_price, 0);
    if v_item_price < 0 then
      raise exception 'El precio unitario no puede ser negativo.';
    end if;
    v_subtotal := v_subtotal + (v_item_qty * v_item_price);

    -- Resolver producto físico (si es combo/kit, descuenta del componente base)
    if v_prod.is_kit is true and v_prod.kit_component_id is not null then
      select * into v_target_prod
      from public.products
      where id = v_prod.kit_component_id and company_id = v_company_id;

      if not found then
        raise exception 'El componente base del combo "%" no existe en tu empresa.', v_prod.name;
      end if;

      insert into _sale_stock_req (product_id, qty)
      values (v_target_prod.id, v_item_qty * greatest(coalesce(v_prod.kit_quantity, 1), 1))
      on conflict (product_id) do update
        set qty = _sale_stock_req.qty + excluded.qty;
    else
      insert into _sale_stock_req (product_id, qty)
      values (v_prod.id, v_item_qty)
      on conflict (product_id) do update
        set qty = _sale_stock_req.qty + excluded.qty;
    end if;
  end loop;

  -- Validar que el descuento no supere el subtotal
  if v_discount > v_subtotal then
    raise exception 'El descuento (%) no puede superar el subtotal (%).', v_discount, v_subtotal;
  end if;

  -- Bloquear filas de productos SIEMPRE en orden ascendente de product_id para evitar deadlocks
  for v_req in
    select product_id, qty
    from _sale_stock_req
    order by product_id asc
  loop
    select * into v_locked
    from public.products
    where id = v_req.product_id and company_id = v_company_id
    for update;

    if coalesce(v_locked.stock, 0) < v_req.qty then
      raise exception 'Stock insuficiente para "%" (disponible: %, solicitado: %)',
        v_locked.name, coalesce(v_locked.stock, 0), v_req.qty;
    end if;
  end loop;

  v_total := v_subtotal - v_discount;

  -- Insertar venta (protección adicional ante unique_violation)
  begin
    insert into public.sales (
      company_id, client_id, user_id, status, items, discount, total,
      payment_method, due_date, notes, receipt_type, serie, seller_name,
      order_type, idempotency_key
    )
    values (
      v_company_id, p_client_id, v_user_id, p_status, p_items, v_discount, v_total,
      coalesce(nullif(trim(p_payment_method), ''), case when p_status = 'pendiente' then 'credito' else 'efectivo' end),
      p_due_date, p_notes,
      coalesce(nullif(trim(p_receipt_type), ''), 'boleta'),
      nullif(trim(coalesce(p_serie, '')), ''),
      nullif(trim(coalesce(p_seller_name, '')), ''),
      nullif(trim(coalesce(p_order_type, '')), ''),
      v_idem
    )
    returning * into v_sale;
  exception when unique_violation then
    if v_idem is not null then
      select * into v_existing_sale
      from public.sales
      where company_id = v_company_id and idempotency_key = v_idem
      limit 1;
      if found then
        if (v_existing_sale.client_id is distinct from p_client_id)
           or (v_existing_sale.status is distinct from p_status)
           or (coalesce(v_existing_sale.discount, 0) <> v_discount)
           or (coalesce(v_existing_sale.items, '[]'::jsonb) <> coalesce(p_items, '[]'::jsonb)) then
          raise exception 'Esta clave de idempotencia ya fue usada con datos de venta distintos. Revisa la lista de ventas antes de volver a emitir.';
        end if;
        return to_jsonb(v_existing_sale);
      end if;
    end if;
    raise;
  end;

  -- Descontar stock y registrar movimientos de inventario en la misma transacción
  for v_req in
    select product_id, qty
    from _sale_stock_req
    order by product_id asc
  loop
    update public.products
    set stock = stock - v_req.qty
    where id = v_req.product_id and company_id = v_company_id;

    insert into public.inventory_movements (
      company_id, product_id, type, quantity, reason, reference, user_id
    )
    values (
      v_company_id, v_req.product_id, 'salida', v_req.qty, 'Venta', v_sale.id::text, v_user_id
    );
  end loop;

  -- Si vino de cotización, marcarla como convertida en la misma transacción
  if p_quote_id is not null then
    update public.quotes
    set status = 'convertida',
        converted_sale_id = v_sale.id,
        updated_at = now()
    where id = p_quote_id and company_id = v_company_id;
  end if;

  return to_jsonb(v_sale);
end;
$$;

revoke all on function public.create_sale_atomic(
  uuid, text, jsonb, numeric, text, date, text, text, text, text, text, text, uuid
) from public, anon;

grant execute on function public.create_sale_atomic(
  uuid, text, jsonb, numeric, text, date, text, text, text, text, text, text, uuid
) to authenticated;

commit;
