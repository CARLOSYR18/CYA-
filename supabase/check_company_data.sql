-- Revisión interna de solo lectura. Ejecutar con visibilidad de todas las empresas.
-- Comparar las membresías con el listado de colaboradores autorizado por cada empresa.
-- Un perfil sin empresa puede estar en registro. Un fundador sin dato puede ser antiguo.
begin transaction read only;

select c.id as empresa_id, c.name as empresa, c.active as empresa_activa,
       p.id as perfil_id, p.full_name as colaborador, p.role as rol, p.active as perfil_activo,
       p.is_platform_admin as plataforma,
       case when c.created_by is not null then c.created_by = p.id end as fundador
from public.profiles p
full join public.companies c on c.id = p.company_id
order by c.name nulls last, p.role, p.full_name;

-- Lista de referencias para revisar. Una fila indica una empresa ausente o distinta.
-- No se infiere la empresa a partir de la fecha, del nombre ni del usuario actual.
with relaciones (origen, registro_id, empresa_id, referencia_id, empresa_referencia) as (
  select 'venta y cliente', s.id, s.company_id, s.client_id, c.company_id
  from public.sales s left join public.clients c on c.id = s.client_id
  union all
  select 'cotización y cliente', q.id, q.company_id, q.client_id, c.company_id
  from public.quotes q left join public.clients c on c.id = q.client_id
  union all
  select 'compra y proveedor', b.id, b.company_id, b.supplier_id, s.company_id
  from public.purchases b left join public.suppliers s on s.id = b.supplier_id
  union all
  select 'movimiento y producto', m.id, m.company_id, m.product_id, p.company_id
  from public.inventory_movements m left join public.products p on p.id = m.product_id
  union all
  select 'producto y categoría', p.id, p.company_id, p.category_id, c.company_id
  from public.products p left join public.categories c on c.id = p.category_id
  union all
  select 'producto y proveedor', p.id, p.company_id, p.supplier_id, s.company_id
  from public.products p left join public.suppliers s on s.id = p.supplier_id
  union all
  select 'combo y componente', p.id, p.company_id, p.kit_component_id, k.company_id
  from public.products p left join public.products k on k.id = p.kit_component_id
  union all
  select 'cliente', id, company_id, null, null from public.clients
  union all
  select 'proveedor', id, company_id, null, null from public.suppliers
  union all
  select 'categoría', id, company_id, null, null from public.categories
)
select * from relaciones
where empresa_id is null
   or (referencia_id is not null and empresa_id is distinct from empresa_referencia)
order by origen, registro_id;

commit;
