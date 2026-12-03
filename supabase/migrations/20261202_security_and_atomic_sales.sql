-- CYA ERP: consolidación de seguridad multitenant, ventas anulables y ajuste atómico de stock.
begin;

-- 1. Aislamiento estricto por empresa (sin auto-vinculación de desconocidos)
create or replace function public.current_company_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.company_id from public.profiles p
  join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and p.active and c.active
$$;

drop policy if exists "companies_member_select" on public.companies;
create policy "companies_member_select" on public.companies
  for select using (id = public.current_company_id());

-- 2. Super Admin de plataforma = exclusivamente profiles.is_platform_admin
create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from public.profiles where id = auth.uid()), false)
$$;

update public.profiles set role = 'admin' where role = 'superadmin';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin','empleado','vendedor'));

create or replace function public.is_company_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.profiles
    where id = auth.uid() and active is not false), false)
$$;

create or replace function public.guard_profiles_update()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if new.is_platform_admin is distinct from old.is_platform_admin then
    raise exception 'No autorizado: is_platform_admin no se puede modificar' using errcode = '42501';
  end if;

  if new.company_id is distinct from old.company_id then
    raise exception 'No autorizado: la empresa solo cambia mediante funciones del sistema' using errcode = '42501';
  end if;

  if new.role is distinct from old.role or new.active is distinct from old.active then
    if not (public.is_platform_admin()
            or (public.is_company_admin() and old.id <> auth.uid())) then
      raise exception 'No autorizado: no puedes cambiar rol o estado' using errcode = '42501';
    end if;
  end if;

  return new;
end $$;

-- 3. El fundador de una empresa queda como 'admin' de SU empresa (nunca 'superadmin')
create or replace function public.create_company(
  p_name text,
  p_ruc text default null,
  p_address text default null,
  p_phone text default null,
  p_logo_url text default null
)
returns jsonb as $$
declare
  v_user_id uuid := auth.uid();
  v_existing_comp uuid;
  v_new_company public.companies%rowtype;
begin
  if v_user_id is null then
    raise exception 'No autenticado.';
  end if;

  select company_id into v_existing_comp from public.profiles where id = v_user_id;
  if v_existing_comp is not null then
    raise exception 'Ya tienes una empresa vinculada a tu cuenta.';
  end if;

  insert into public.companies (name, ruc, address, phone, logo_url, plan, active)
  values (trim(p_name), nullif(trim(p_ruc), ''), nullif(trim(p_address), ''), nullif(trim(p_phone), ''), nullif(trim(p_logo_url), ''), 'free', true)
  returning * into v_new_company;

  update public.profiles
  set company_id = v_new_company.id,
      role = 'admin'
  where id = v_user_id;

  return to_jsonb(v_new_company);
end;
$$ language plpgsql security definer;

-- 4. Ventas: columnas de descuento/vencimiento y estado 'anulado'
alter table public.sales add column if not exists discount numeric(12,2) not null default 0;
alter table public.sales add column if not exists due_date date;
alter table public.sales drop constraint if exists sales_status_check;
alter table public.sales add constraint sales_status_check
  check (status in ('pagado','pendiente','cancelado','anulado'));

-- 5. Ajuste atómico de stock con bloqueo de fila (FOR UPDATE) para evitar condiciones de carrera
create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_delta numeric
)
returns numeric as $$
declare
  v_company_id uuid := public.current_company_id();
  v_current numeric;
  v_next numeric;
begin
  if v_company_id is null then
    raise exception 'No tienes una empresa activa asignada.' using errcode = '42501';
  end if;

  select stock into v_current
  from public.products
  where id = p_product_id and company_id = v_company_id
  for update;

  if not found then
    raise exception 'Producto no encontrado o no pertenece a tu empresa.';
  end if;

  v_next := greatest(0, coalesce(v_current, 0) + coalesce(p_delta, 0));

  update public.products
  set stock = v_next
  where id = p_product_id and company_id = v_company_id;

  return v_next;
end;
$$ language plpgsql security definer set search_path = public;

grant execute on function public.adjust_product_stock(uuid, numeric) to authenticated;

commit;
