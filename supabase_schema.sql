-- Script SQL para sincronização GRATUITA entre dois celulares e captura automática
-- de notificações (Itaú, Bradesco e Mercado Pago/Pix) via Supabase (plano Free).
--
-- COMO USAR:
-- 1. Crie uma conta gratuita em https://supabase.com e um novo projeto.
-- 2. No menu lateral, clique em "SQL Editor" -> "New query".
-- 3. Cole ESTE script inteiro e clique em "Run".
-- (Pode rodar novamente sem perder dados caso já tenha criado a tabela antes.)

-- 1) Tabela principal do orçamento familiar (sincronização entre casal)
create table if not exists public.family_budgets (
  household_code text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.family_budgets enable row level security;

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

-- 2) Caixa de entrada para notificações automáticas do Android (MacroDroid)
-- O MacroDroid faz um POST simples aqui sempre que chegar notificação do
-- Itaú, Bradesco ou Mercado Pago. Ao abrir o Lar & Conta, o app lê e organiza!
create table if not exists public.incoming_notifications (
  id bigserial primary key,
  household_code text not null check (char_length(household_code) >= 8),
  app_source text not null default 'android',
  title text,
  body text not null,
  status text not null default 'pending' check (status in ('pending', 'imported', 'ignored')),
  created_at timestamptz not null default now()
);

create index if not exists idx_incoming_notifications_lookup
  on public.incoming_notifications (household_code, status, created_at desc);

alter table public.incoming_notifications enable row level security;

drop policy if exists "incoming_notif_select" on public.incoming_notifications;
drop policy if exists "incoming_notif_insert" on public.incoming_notifications;
drop policy if exists "incoming_notif_update" on public.incoming_notifications;
drop policy if exists "incoming_notif_delete" on public.incoming_notifications;

create policy "incoming_notif_select"
  on public.incoming_notifications for select
  using (char_length(household_code) >= 8);

create policy "incoming_notif_insert"
  on public.incoming_notifications for insert
  with check (char_length(household_code) >= 8);

create policy "incoming_notif_update"
  on public.incoming_notifications for update
  using (char_length(household_code) >= 8)
  with check (char_length(household_code) >= 8);

create policy "incoming_notif_delete"
  on public.incoming_notifications for delete
  using (char_length(household_code) >= 8);
