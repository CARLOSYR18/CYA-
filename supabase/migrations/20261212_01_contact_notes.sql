-- Compatibilidad con instalaciones que se crearon antes de incorporar las notas.
-- Los contactos existentes conservan todos sus datos.
begin;
alter table public.clients add column if not exists notes text;
alter table public.suppliers add column if not exists notes text;
notify pgrst, 'reload schema';
commit;
