-- Script SQL para sincronização GRATUITA entre dois celulares usando Supabase (plano Free).
-- 1. Crie uma conta gratuita em https://supabase.com e um novo projeto.
-- 2. No menu lateral, clique em "SQL Editor" -> "New query".
-- 3. Cole este script inteiro e clique em "Run".

create table if not exists public.family_budgets (
  household_code text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Ativa Row Level Security (RLS)
alter table public.family_budgets enable row level security;

-- Política simples para uso familiar privado com código da família.
-- Dica de segurança: escolha um "Código da sua família" longo e difícil de adivinhar
-- (ex.: casa-oliveira-9f3k-2026-x7m) e nunca compartilhe a URL/Key publicamente.
drop policy if exists "family_budgets_select" on public.family_budgets;
drop policy if exists "family_budgets_insert" on public.family_budgets;
drop policy if exists "family_budgets_update" on public.family_budgets;

create policy "family_budgets_select"
  on public.family_budgets for select
  using (true);

create policy "family_budgets_insert"
  on public.family_budgets for insert
  with check (char_length(household_code) >= 8);

create policy "family_budgets_update"
  on public.family_budgets for update
  using (char_length(household_code) >= 8)
  with check (char_length(household_code) >= 8);
