-- One-time setup on the Backend the contract suite runs against (staging, then prod).
-- Run it in Backend › Database › SQL. It is idempotent.

create table if not exists public.contract_todos (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now()
);
alter table public.contract_todos enable row level security;
alter table public.contract_todos replica identity full;

drop policy if exists "own rows" on public.contract_todos;
create policy "own rows" on public.contract_todos
  for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid());

-- Realtime: database changes on this table.
do $$
begin
  -- Switching Realtime on (Backend › Realtime) creates the publication; until then
  -- there is nothing to add to. Choosing the table there does the same as this.
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and tablename = 'contract_todos'
     ) then
    alter publication supabase_realtime add table public.contract_todos;
  end if;
end $$;

-- Storage: in the private bucket "contract" each user owns <their id>/…
-- The suite creates the bucket through the Storage API (createBucket): a
-- Backend's buckets live in Naijacloud object storage, not in this table.

drop policy if exists "contract own folder" on storage.objects;
create policy "contract own folder" on storage.objects
  for all to authenticated
  using (bucket_id = 'contract' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'contract' and (storage.foldername(name))[1] = auth.uid()::text);

-- RPC: a function the suite calls.
create or replace function public.contract_whoami()
returns uuid language sql stable as $$ select auth.uid() $$;
