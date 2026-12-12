-- Solo se reconoce la empresa explícita del perfil. No reasignar vínculos históricos.
begin;

-- La ficha de empresa incluye un correo comercial distinto del correo de acceso.
alter table public.companies add column if not exists email text;

create or replace function public.current_company_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.company_id from public.profiles p
  join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and p.active and c.active and not p.is_platform_admin
$$;

drop policy if exists "companies_member_select" on public.companies;
create policy "companies_member_select" on public.companies
  for select using (id = public.current_company_id());

-- Serializar el registro para que dos solicitudes no creen empresas duplicadas.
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

  select company_id into v_existing_comp
  from public.profiles
  where id = v_user_id and active and not is_platform_admin
  for update;
  if not found then
    raise exception 'No hay un perfil activo para crear la empresa.';
  end if;
  if v_existing_comp is not null then
    raise exception 'Ya tienes una empresa vinculada a tu cuenta.';
  end if;

  insert into public.companies (name, ruc, address, phone, logo_url, plan, active, created_by)
  values (trim(p_name), nullif(trim(p_ruc), ''), nullif(trim(p_address), ''), nullif(trim(p_phone), ''), nullif(trim(p_logo_url), ''), 'free', true, v_user_id)
  returning * into v_new_company;

  update public.profiles
  set company_id = v_new_company.id,
      role = 'admin'
  where id = v_user_id;

  return to_jsonb(v_new_company);
end;
$$ language plpgsql security definer set search_path = public;

notify pgrst, 'reload schema';
commit;
