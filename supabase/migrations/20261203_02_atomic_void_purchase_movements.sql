-- ============================================================================
-- CYA ERP — MIGRACIÓN 02: ANULACIÓN, COMPRAS Y MOVIMIENTOS ATÓMICOS
-- ============================================================================
begin;

-- ----------------------------------------------------------------------------
-- 1. ANULAR VENTA ATÓMICA (solo admin; devuelve stock según movimientos reales)
-- ----------------------------------------------------------------------------
create or replace function public.void_sale_atomic(
  p_sale_id uuid,
  p_reason text default 'Anulación de venta'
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
  v_sale public.sales%rowtype;
  v_clean_reason text := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Anulación de venta');
  v_cancel_note text;
  v_updated_notes text;
  v_mov record;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_target_pid uuid;
  v_target_qty numeric;
  v_has_movements boolean := false;
  v_req record;
  v_locked public.products%rowtype;
begin
  if v_user_id is null or v_company_id is null then
    raise exception 'No autenticado o sin empresa activa.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is distinct from 'admin' then
    raise exception 'Solo un administrador puede anular ventas.' using errcode = '42501';
  end if;

  -- Bloquear venta para evitar doble anulación simultánea
  select * into v_sale
  from public.sales
  where id = p_sale_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Venta no encontrada en tu empresa.';
  end if;

  if v_sale.status = 'anulado' then
    raise exception 'Esta venta ya fue anulada previamente.';
  end if;

  create temp table if not exists _void_stock_ret (
    product_id uuid primary key,
    qty numeric not null
  ) on commit drop;
  truncate table _void_stock_ret;

  -- 1) Usar movimientos realmente registrados para esta venta
  for v_mov in
    select m.product_id, m.quantity
    from public.inventory_movements m
    where m.company_id = v_company_id
      and m.reference = p_sale_id::text
      and m.type = 'salida'
  loop
    v_has_movements := true;

    select * into v_prod
    from public.products
    where id = v_mov.product_id and company_id = v_company_id;

    -- Contemplar ventas antiguas cuyo movimiento se guardó con el id del combo
    if found and v_prod.is_kit is true and v_prod.kit_component_id is not null then
      v_target_pid := v_prod.kit_component_id;
      v_target_qty := v_mov.quantity * greatest(coalesce(v_prod.kit_quantity, 1), 1);
    else
      v_target_pid := v_mov.product_id;
      v_target_qty := v_mov.quantity;
    end if;

    if v_target_pid is not null and v_target_qty > 0 then
      insert into _void_stock_ret (product_id, qty)
      values (v_target_pid, v_target_qty)
      on conflict (product_id) do update
        set qty = _void_stock_ret.qty + excluded.qty;
    end if;
  end loop;

  -- 2) Respaldo solo para ventas históricas sin movimientos registrados
  if not v_has_movements and jsonb_typeof(v_sale.items) = 'array' then
    for v_item in select * from jsonb_array_elements(v_sale.items)
    loop
      begin
        v_target_pid := (v_item->>'product_id')::uuid;
      exception when others then
        v_target_pid := null;
      end;
      v_target_qty := coalesce((v_item->>'quantity')::numeric, 0);

      if v_target_pid is not null and v_target_qty > 0 then
        select * into v_prod
        from public.products
        where id = v_target_pid and company_id = v_company_id;

        if found and v_prod.is_kit is true and v_prod.kit_component_id is not null then
          v_target_pid := v_prod.kit_component_id;
          v_target_qty := v_target_qty * greatest(coalesce(v_prod.kit_quantity, 1), 1);
        end if;

        insert into _void_stock_ret (product_id, qty)
        values (v_target_pid, v_target_qty)
        on conflict (product_id) do update
          set qty = _void_stock_ret.qty + excluded.qty;
      end if;
    end loop;
  end if;

  -- Bloquear productos en orden ascendente de id para evitar deadlocks
  for v_req in
    select product_id, qty from _void_stock_ret order by product_id asc
  loop
    select * into v_locked
    from public.products
    where id = v_req.product_id and company_id = v_company_id
    for update;

    if found then
      update public.products
      set stock = stock + v_req.qty
      where id = v_req.product_id and company_id = v_company_id;

      insert into public.inventory_movements (
        company_id, product_id, type, quantity, reason, reference, user_id
      )
      values (
        v_company_id,
        v_req.product_id,
        'entrada',
        v_req.qty,
        'Retorno por anulación de venta #' || left(p_sale_id::text, 8) || ': ' || v_clean_reason,
        p_sale_id::text,
        v_user_id
      );
    end if;
  end loop;

  v_cancel_note := '[ANULADA ' || to_char(now() at time zone 'America/Lima', 'DD/MM/YYYY') || ']: ' || v_clean_reason;
  v_updated_notes := case
    when v_sale.notes is not null and length(trim(v_sale.notes)) > 0 then v_sale.notes || ' | ' || v_cancel_note
    else v_cancel_note
  end;

  update public.sales
  set status = 'anulado',
      notes = v_updated_notes
  where id = p_sale_id and company_id = v_company_id
  returning * into v_sale;

  return to_jsonb(v_sale);
end;
$$;

revoke all on function public.void_sale_atomic(uuid, text) from public, anon;
grant execute on function public.void_sale_atomic(uuid, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. CREAR COMPRA ATÓMICA (admin y empleado; si estado = 'recibido', ingresa stock)
-- ----------------------------------------------------------------------------
create or replace function public.create_purchase_atomic(
  p_supplier_id uuid default null,
  p_status text default 'pendiente',
  p_items jsonb default '[]'::jsonb,
  p_notes text default null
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
  v_item jsonb;
  v_pid uuid;
  v_qty numeric;
  v_cost numeric;
  v_total numeric := 0;
  v_prod public.products%rowtype;
  v_target_pid uuid;
  v_target_qty numeric;
  v_purchase public.purchases%rowtype;
  v_req record;
  v_locked public.products%rowtype;
begin
  if v_user_id is null or v_company_id is null then
    raise exception 'No autenticado o sin empresa activa.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is null or v_role not in ('admin', 'empleado') then
    raise exception 'No tienes permisos para registrar compras.' using errcode = '42501';
  end if;

  if p_status not in ('pendiente', 'recibido') then
    raise exception 'Estado de compra inválido: %', p_status;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'La compra necesita al menos un producto.';
  end if;

  if p_supplier_id is not null then
    if not exists (
      select 1 from public.suppliers
      where id = p_supplier_id and company_id = v_company_id
    ) then
      raise exception 'El proveedor seleccionado no pertenece a tu empresa.' using errcode = '42501';
    end if;
  end if;

  create temp table if not exists _purchase_stock_add (
    product_id uuid primary key,
    qty numeric not null
  ) on commit drop;
  truncate table _purchase_stock_add;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    begin
      v_pid := (v_item->>'product_id')::uuid;
    exception when others then
      raise exception 'Producto inválido en el detalle de compra.';
    end;

    v_qty := coalesce((v_item->>'quantity')::numeric, 0);
    v_cost := coalesce((v_item->>'unit_cost')::numeric, 0);
    if v_qty <= 0 then
      raise exception 'Todas las cantidades de compra deben ser mayores a 0.';
    end if;
    if v_cost < 0 then
      raise exception 'El costo unitario no puede ser negativo.';
    end if;

    select * into v_prod
    from public.products
    where id = v_pid and company_id = v_company_id;

    if not found then
      raise exception 'Uno de los productos no existe o no pertenece a tu empresa.' using errcode = '42501';
    end if;

    v_total := v_total + (v_qty * v_cost);

    if v_prod.is_kit is true and v_prod.kit_component_id is not null then
      v_target_pid := v_prod.kit_component_id;
      v_target_qty := v_qty * greatest(coalesce(v_prod.kit_quantity, 1), 1);
    else
      v_target_pid := v_prod.id;
      v_target_qty := v_qty;
    end if;

    insert into _purchase_stock_add (product_id, qty)
    values (v_target_pid, v_target_qty)
    on conflict (product_id) do update
      set qty = _purchase_stock_add.qty + excluded.qty;
  end loop;

  insert into public.purchases (
    company_id, supplier_id, user_id, status, items, total, notes
  )
  values (
    v_company_id, p_supplier_id, v_user_id, p_status, p_items, v_total, p_notes
  )
  returning * into v_purchase;

  if p_status = 'recibido' then
    for v_req in
      select product_id, qty from _purchase_stock_add order by product_id asc
    loop
      select * into v_locked
      from public.products
      where id = v_req.product_id and company_id = v_company_id
      for update;

      if not found then
        raise exception 'Producto no encontrado al ingresar stock de compra.';
      end if;

      update public.products
      set stock = stock + v_req.qty
      where id = v_req.product_id and company_id = v_company_id;

      insert into public.inventory_movements (
        company_id, product_id, type, quantity, reason, reference, user_id
      )
      values (
        v_company_id, v_req.product_id, 'entrada', v_req.qty, 'Compra a proveedor', v_purchase.id::text, v_user_id
      );
    end loop;
  end if;

  return to_jsonb(v_purchase);
end;
$$;

revoke all on function public.create_purchase_atomic(uuid, text, jsonb, text) from public, anon;
grant execute on function public.create_purchase_atomic(uuid, text, jsonb, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. RECIBIR COMPRA ATÓMICA (admin y empleado; bloquea recepción duplicada)
-- ----------------------------------------------------------------------------
create or replace function public.receive_purchase_atomic(
  p_purchase_id uuid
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
  v_purchase public.purchases%rowtype;
  v_item jsonb;
  v_pid uuid;
  v_qty numeric;
  v_prod public.products%rowtype;
  v_target_pid uuid;
  v_target_qty numeric;
  v_req record;
  v_locked public.products%rowtype;
begin
  if v_user_id is null or v_company_id is null then
    raise exception 'No autenticado o sin empresa activa.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is null or v_role not in ('admin', 'empleado') then
    raise exception 'No tienes permisos para recibir compras.' using errcode = '42501';
  end if;

  select * into v_purchase
  from public.purchases
  where id = p_purchase_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Compra no encontrada en tu empresa.';
  end if;

  if v_purchase.status = 'recibido' then
    raise exception 'Esta compra ya fue recibida previamente.';
  end if;

  if v_purchase.status = 'cancelado' then
    raise exception 'No se puede recibir una compra cancelada.';
  end if;

  create temp table if not exists _recv_stock_add (
    product_id uuid primary key,
    qty numeric not null
  ) on commit drop;
  truncate table _recv_stock_add;

  if jsonb_typeof(v_purchase.items) = 'array' then
    for v_item in select * from jsonb_array_elements(v_purchase.items)
    loop
      v_pid := (v_item->>'product_id')::uuid;
      v_qty := coalesce((v_item->>'quantity')::numeric, 0);
      if v_qty <= 0 then
        raise exception 'Cantidad inválida en el detalle de la compra.';
      end if;

      select * into v_prod
      from public.products
      where id = v_pid and company_id = v_company_id;

      if not found then
        raise exception 'Producto de la compra no encontrado en tu empresa.';
      end if;

      if v_prod.is_kit is true and v_prod.kit_component_id is not null then
        v_target_pid := v_prod.kit_component_id;
        v_target_qty := v_qty * greatest(coalesce(v_prod.kit_quantity, 1), 1);
      else
        v_target_pid := v_prod.id;
        v_target_qty := v_qty;
      end if;

      insert into _recv_stock_add (product_id, qty)
      values (v_target_pid, v_target_qty)
      on conflict (product_id) do update
        set qty = _recv_stock_add.qty + excluded.qty;
    end loop;
  end if;

  for v_req in
    select product_id, qty from _recv_stock_add order by product_id asc
  loop
    select * into v_locked
    from public.products
    where id = v_req.product_id and company_id = v_company_id
    for update;

    if not found then
      raise exception 'Producto no encontrado al recibir compra.';
    end if;

    update public.products
    set stock = stock + v_req.qty
    where id = v_req.product_id and company_id = v_company_id;

    insert into public.inventory_movements (
      company_id, product_id, type, quantity, reason, reference, user_id
    )
    values (
      v_company_id, v_req.product_id, 'entrada', v_req.qty, 'Compra a proveedor', v_purchase.id::text, v_user_id
    );
  end loop;

  update public.purchases
  set status = 'recibido'
  where id = p_purchase_id and company_id = v_company_id
  returning * into v_purchase;

  return to_jsonb(v_purchase);
end;
$$;

revoke all on function public.receive_purchase_atomic(uuid) from public, anon;
grant execute on function public.receive_purchase_atomic(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 4. MOVIMIENTOS DE INVENTARIO ATÓMICOS (crear, editar, borrar)
-- ----------------------------------------------------------------------------
create or replace function public._is_system_movement(
  p_company_id uuid,
  p_reason text,
  p_reference text
)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_ref_uuid uuid;
begin
  if coalesce(p_reason, '') ilike 'Venta%'
     or coalesce(p_reason, '') ilike 'Compra a proveedor%'
     or coalesce(p_reason, '') ilike 'Retorno por anulación%' then
    return true;
  end if;

  if p_reference is not null and trim(p_reference) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    v_ref_uuid := trim(p_reference)::uuid;
    if exists (select 1 from public.sales where id = v_ref_uuid and company_id = p_company_id)
       or exists (select 1 from public.purchases where id = v_ref_uuid and company_id = p_company_id) then
      return true;
    end if;
  end if;

  return false;
end;
$$;

revoke all on function public._is_system_movement(uuid, text, text) from public, anon;

-- 4a) Crear movimiento manual (admin y empleado)
create or replace function public.create_movement_atomic(
  p_product_id uuid,
  p_type text,
  p_quantity numeric,
  p_reason text default null,
  p_reference text default null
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
  v_prod public.products%rowtype;
  v_target public.products%rowtype;
  v_target_pid uuid;
  v_effective_qty numeric;
  v_delta numeric;
  v_next numeric;
  v_mov public.inventory_movements%rowtype;
begin
  if v_user_id is null or v_company_id is null then
    raise exception 'No autenticado o sin empresa activa.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is null or v_role not in ('admin', 'empleado') then
    raise exception 'No tienes permisos para registrar movimientos de inventario.' using errcode = '42501';
  end if;

  if p_type not in ('entrada', 'salida') then
    raise exception 'Tipo de movimiento inválido: %', p_type;
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor a 0.';
  end if;

  select * into v_prod
  from public.products
  where id = p_product_id and company_id = v_company_id;

  if not found then
    raise exception 'Producto no encontrado en tu empresa.' using errcode = '42501';
  end if;

  if v_prod.is_kit is true and v_prod.kit_component_id is not null then
    v_target_pid := v_prod.kit_component_id;
    v_effective_qty := p_quantity * greatest(coalesce(v_prod.kit_quantity, 1), 1);
  else
    v_target_pid := v_prod.id;
    v_effective_qty := p_quantity;
  end if;

  select * into v_target
  from public.products
  where id = v_target_pid and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Producto físico no encontrado en tu empresa.';
  end if;

  v_delta := case when p_type = 'entrada' then v_effective_qty else -v_effective_qty end;
  v_next := coalesce(v_target.stock, 0) + v_delta;

  if v_next < 0 then
    raise exception 'Stock insuficiente para "%" (disponible: %, solicitado: %)',
      v_target.name, coalesce(v_target.stock, 0), v_effective_qty;
  end if;

  update public.products
  set stock = v_next
  where id = v_target_pid and company_id = v_company_id;

  insert into public.inventory_movements (
    company_id, product_id, type, quantity, reason, reference, user_id
  )
  values (
    v_company_id, v_target_pid, p_type, v_effective_qty, p_reason, nullif(trim(coalesce(p_reference, '')), ''), v_user_id
  )
  returning * into v_mov;

  return to_jsonb(v_mov);
end;
$$;

revoke all on function public.create_movement_atomic(uuid, text, numeric, text, text) from public, anon;
grant execute on function public.create_movement_atomic(uuid, text, numeric, text, text) to authenticated;

-- 4b) Editar movimiento manual (admin y empleado; prohíbe movimientos de ventas/compras/anulaciones)
create or replace function public.update_movement_atomic(
  p_movement_id uuid,
  p_product_id uuid,
  p_type text,
  p_quantity numeric,
  p_reason text default null,
  p_reference text default null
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
  v_orig public.inventory_movements%rowtype;
  v_old_delta numeric;
  v_new_delta numeric;
  v_new_prod public.products%rowtype;
  v_old_target_pid uuid;
  v_new_target_pid uuid;
  v_new_effective_qty numeric;
  v_req record;
  v_locked public.products%rowtype;
  v_next numeric;
  v_mov public.inventory_movements%rowtype;
begin
  if v_user_id is null or v_company_id is null then
    raise exception 'No autenticado o sin empresa activa.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is null or v_role not in ('admin', 'empleado') then
    raise exception 'No tienes permisos para editar movimientos de inventario.' using errcode = '42501';
  end if;

  if p_type not in ('entrada', 'salida') then
    raise exception 'Tipo de movimiento inválido: %', p_type;
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor a 0.';
  end if;

  select * into v_orig
  from public.inventory_movements
  where id = p_movement_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Movimiento no encontrado en tu empresa.';
  end if;

  if public._is_system_movement(v_company_id, v_orig.reason, v_orig.reference) then
    raise exception 'No se pueden editar movimientos generados por ventas, compras o anulaciones.';
  end if;

  select * into v_new_prod
  from public.products
  where id = p_product_id and company_id = v_company_id;

  if not found then
    raise exception 'Producto destino no encontrado en tu empresa.' using errcode = '42501';
  end if;

  v_old_target_pid := v_orig.product_id;
  v_old_delta := case when v_orig.type = 'entrada' then -v_orig.quantity else v_orig.quantity end;

  if v_new_prod.is_kit is true and v_new_prod.kit_component_id is not null then
    v_new_target_pid := v_new_prod.kit_component_id;
    v_new_effective_qty := p_quantity * greatest(coalesce(v_new_prod.kit_quantity, 1), 1);
  else
    v_new_target_pid := v_new_prod.id;
    v_new_effective_qty := p_quantity;
  end if;
  v_new_delta := case when p_type = 'entrada' then v_new_effective_qty else -v_new_effective_qty end;

  create temp table if not exists _mov_delta (
    product_id uuid primary key,
    delta numeric not null
  ) on commit drop;
  truncate table _mov_delta;

  insert into _mov_delta (product_id, delta) values (v_old_target_pid, v_old_delta)
  on conflict (product_id) do update set delta = _mov_delta.delta + excluded.delta;

  insert into _mov_delta (product_id, delta) values (v_new_target_pid, v_new_delta)
  on conflict (product_id) do update set delta = _mov_delta.delta + excluded.delta;

  -- Bloquear en orden ascendente y verificar que ningún stock quede negativo
  for v_req in
    select product_id, delta from _mov_delta order by product_id asc
  loop
    select * into v_locked
    from public.products
    where id = v_req.product_id and company_id = v_company_id
    for update;

    if not found then
      raise exception 'Producto afectado no encontrado.';
    end if;

    v_next := coalesce(v_locked.stock, 0) + v_req.delta;
    if v_next < 0 then
      raise exception 'La edición dejaría stock negativo para "%" (disponible: %, resultante: %)',
        v_locked.name, coalesce(v_locked.stock, 0), v_next;
    end if;
  end loop;

  for v_req in
    select product_id, delta from _mov_delta order by product_id asc
  loop
    update public.products
    set stock = stock + v_req.delta
    where id = v_req.product_id and company_id = v_company_id;
  end loop;

  update public.inventory_movements
  set product_id = v_new_target_pid,
      type = p_type,
      quantity = v_new_effective_qty,
      reason = p_reason,
      reference = nullif(trim(coalesce(p_reference, '')), '')
  where id = p_movement_id and company_id = v_company_id
  returning * into v_mov;

  return to_jsonb(v_mov);
end;
$$;

revoke all on function public.update_movement_atomic(uuid, uuid, text, numeric, text, text) from public, anon;
grant execute on function public.update_movement_atomic(uuid, uuid, text, numeric, text, text) to authenticated;

-- 4c) Borrar movimiento manual (solo admin; prohíbe movimientos de ventas/compras/anulaciones)
create or replace function public.delete_movement_atomic(
  p_movement_id uuid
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
  v_orig public.inventory_movements%rowtype;
  v_locked public.products%rowtype;
  v_delta numeric;
  v_next numeric;
begin
  if v_user_id is null or v_company_id is null then
    raise exception 'No autenticado o sin empresa activa.' using errcode = '42501';
  end if;

  select role into v_role
  from public.profiles
  where id = v_user_id and company_id = v_company_id and active is true;

  if v_role is distinct from 'admin' then
    raise exception 'Solo un administrador puede eliminar movimientos de inventario.' using errcode = '42501';
  end if;

  select * into v_orig
  from public.inventory_movements
  where id = p_movement_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Movimiento no encontrado en tu empresa.';
  end if;

  if public._is_system_movement(v_company_id, v_orig.reason, v_orig.reference) then
    raise exception 'No se pueden eliminar movimientos generados por ventas, compras o anulaciones.';
  end if;

  v_delta := case when v_orig.type = 'entrada' then -v_orig.quantity else v_orig.quantity end;

  select * into v_locked
  from public.products
  where id = v_orig.product_id and company_id = v_company_id
  for update;

  if found then
    v_next := coalesce(v_locked.stock, 0) + v_delta;
    if v_next < 0 then
      raise exception 'No se puede eliminar el movimiento porque "%" quedaría con stock negativo (disponible: %, resultante: %)',
        v_locked.name, coalesce(v_locked.stock, 0), v_next;
    end if;

    update public.products
    set stock = v_next
    where id = v_orig.product_id and company_id = v_company_id;
  end if;

  delete from public.inventory_movements
  where id = p_movement_id and company_id = v_company_id;

  return jsonb_build_object('deleted', true, 'id', p_movement_id);
end;
$$;

revoke all on function public.delete_movement_atomic(uuid) from public, anon;
grant execute on function public.delete_movement_atomic(uuid) to authenticated;

commit;
