-- ============================================================
-- 012: 121 Conclave pairs saved on the server.
-- Run AFTER 011. Run ONCE in the Supabase SQL editor (re-runnable).
--
-- Until now the aligned pairs of /121-conclave lived only in the browser
-- of whoever created them, so another person / device saw an empty list
-- ("the mapping is not sticking"). This table makes the list shared.
--
--   member_a / member_b: the two paired members (ids from `members`).
--   A member can be in ONE pair only, and the same pair can't repeat:
--   unique indexes on each side + on the unordered pair.
-- ============================================================

create table if not exists public.conclave_pairs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  member_a uuid not null references public.members(id) on delete cascade,
  member_b uuid not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (member_a <> member_b)
);

create unique index if not exists conclave_pairs_a_uq on public.conclave_pairs (tenant_id, member_a);
create unique index if not exists conclave_pairs_b_uq on public.conclave_pairs (tenant_id, member_b);
create unique index if not exists conclave_pairs_pair_uq
  on public.conclave_pairs (tenant_id, least(member_a, member_b), greatest(member_a, member_b));

-- Server-only data: RLS on, NO public policies (the server client uses the service role).
alter table public.conclave_pairs enable row level security;
