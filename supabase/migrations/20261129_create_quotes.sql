-- =========================================================================
-- MÓDULO DE COTIZACIONES / PROFORMAS (public.quotes)
-- =========================================================================

create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  quote_number text not null,
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  client_document text,
  client_phone text,
  valid_until date,
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(12,2) not null default 0,
  discount numeric(12,2) not null default 0,
  total numeric(12,2) not null default 0,
  status text not null default 'pendiente',
  converted_sale_id uuid references public.sales(id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Índices para consultas rápidas por empresa y fecha
create index if not exists idx_quotes_company_created
  on public.quotes (company_id, created_at desc);

create index if not exists idx_quotes_status
  on public.quotes (company_id, status);

-- Seguridad RLS aislada por empresa (mismo patrón que sales/purchases)
alter table public.quotes enable row level security;

drop policy if exists "quotes_isolation" on public.quotes;
create policy "quotes_isolation" on public.quotes
  for all
  using (company_id = public.current_company_id())
  with check (company_id = public.current_company_id());
