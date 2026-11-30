-- ============================================================
-- GALLERIA OS - Schema di produzione
-- Supabase Auth + Row Level Security per ruolo
-- Ruoli: amministratore, collaboratore, agenzia
-- ============================================================

-- ---------- PROFILI ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nome text not null default '',
  email text not null default '',
  ruolo text not null default 'collaboratore'
    check (ruolo in ('amministratore','collaboratore','agenzia')),
  agenzia text,
  attivo boolean not null default false,
  created_at timestamptz not null default now()
);

-- Profilo creato automaticamente alla registrazione (NON attivo:
-- un amministratore deve approvarlo dalla sezione Accessi)
create or replace function public.gos_handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, nome, email, attivo)
  values (new.id, coalesce(new.raw_user_meta_data->>'nome',''), coalesce(new.email,''), false)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists gos_on_auth_user_created on auth.users;
create trigger gos_on_auth_user_created
  after insert on auth.users
  for each row execute function public.gos_handle_new_user();

-- Un utente non amministratore non può cambiare il proprio ruolo/stato
create or replace function public.gos_guard_profile()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.gos_is_admin() then
    new.ruolo  := old.ruolo;
    new.attivo := old.attivo;
    new.agenzia := old.agenzia;
    new.email  := old.email;
  end if;
  return new;
end $$;

drop trigger if exists gos_guard_profile on public.profiles;
create trigger gos_guard_profile
  before update on public.profiles
  for each row execute function public.gos_guard_profile();

-- Ruolo dell'utente corrente (null se non attivo)
create or replace function public.gos_role()
returns text language sql stable security definer set search_path = public as $$
  select ruolo from public.profiles where id = auth.uid() and attivo limit 1
$$;

create or replace function public.gos_is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.gos_role() in ('amministratore','collaboratore')
$$;

create or replace function public.gos_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.gos_role() = 'amministratore'
$$;

-- ---------- TABELLE ----------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  tipo text not null default 'residenziale',   -- residenziale | acquisizione | altro
  descrizione text not null default '',
  stato text not null default 'Attivo',
  consegna text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects on delete cascade,
  nome text not null,
  piano text not null default '',
  tipologia text not null default '',
  mq numeric,
  prezzo numeric,
  stato text not null default 'Da verificare'
    check (stato in ('Da verificare','Disponibile','Opzionata','Riservata','Venduta','Non in vendita')),
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  email text not null default '',
  telefono text not null default '',
  provenienza text not null default '',
  stato text not null default 'Nuovo'
    check (stato in ('Nuovo','In contatto','In trattativa','Cliente','Chiuso')),
  project_id uuid references public.projects on delete set null,
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.agencies (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  referente text not null default '',
  email text not null default '',
  telefono text not null default '',
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  categoria text not null default '',          -- impresa, tecnico, consulente, fornitura...
  referente text not null default '',
  email text not null default '',
  telefono text not null default '',
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.deals (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid references public.units on delete set null,
  client_id uuid references public.clients on delete set null,
  agency_id uuid references public.agencies on delete set null,
  stato text not null default 'Proposta'
    check (stato in ('Proposta','Opzione','Preliminare','Rogito','Sfumata')),
  importo numeric,
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  titolo text not null,
  note text not null default '',
  project_id uuid references public.projects on delete set null,
  scadenza date,
  stato text not null default 'Da fare'
    check (stato in ('Da fare','In corso','Completata')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  titolo text not null,
  luogo text not null default '',
  inizio timestamptz not null,
  fine timestamptz,
  project_id uuid references public.projects on delete set null,
  note text not null default '',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  bucket text not null default 'documenti',    -- 'documenti' (interno) | 'condivisi' (visibile alle agenzie)
  path text not null,
  categoria text not null default '',
  project_id uuid references public.projects on delete set null,
  condiviso_agenzie boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- updated_at automatico
create or replace function public.gos_touch()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

do $$ declare t text;
begin
  foreach t in array array['projects','units','clients','agencies','suppliers','deals','tasks','events'] loop
    execute format('drop trigger if exists gos_touch_%I on public.%I', t, t);
    execute format('create trigger gos_touch_%I before update on public.%I for each row execute function public.gos_touch()', t, t);
  end loop;
end $$;

-- ---------- ROW LEVEL SECURITY ----------
alter table public.profiles  enable row level security;
alter table public.projects  enable row level security;
alter table public.units     enable row level security;
alter table public.clients   enable row level security;
alter table public.agencies  enable row level security;
alter table public.suppliers enable row level security;
alter table public.deals     enable row level security;
alter table public.tasks     enable row level security;
alter table public.events    enable row level security;
alter table public.documents enable row level security;

-- PROFILI: ognuno vede il proprio; gli amministratori vedono e gestiscono tutti
drop policy if exists "profili_own" on public.profiles;
create policy "profili_own" on public.profiles
  for select to authenticated using (id = auth.uid() or public.gos_is_admin());
drop policy if exists "profili_update_own_nome" on public.profiles;
create policy "profili_update_own_nome" on public.profiles
  for update to authenticated using (id = auth.uid() and attivo)
  with check (id = auth.uid() and attivo);
drop policy if exists "profili_admin_update" on public.profiles;
create policy "profili_admin_update" on public.profiles
  for update to authenticated using (public.gos_is_admin()) with check (true);
drop policy if exists "profili_admin_delete" on public.profiles;
create policy "profili_admin_delete" on public.profiles
  for delete to authenticated using (public.gos_is_admin() and id <> auth.uid());

-- STAFF: accesso completo a tutte le tabelle operative
do $$ declare t text;
begin
  foreach t in array array['projects','units','clients','agencies','suppliers','deals','tasks','events','documents'] loop
    execute format('drop policy if exists "staff_all_%I" on public.%I', t, t);
    execute format('create policy "staff_all_%I" on public.%I for all to authenticated using (public.gos_is_staff()) with check (public.gos_is_staff())', t, t);
  end loop;
end $$;

-- AGENZIE: visibilità limitata
drop policy if exists "agenzia_projects" on public.projects;
create policy "agenzia_projects" on public.projects
  for select to authenticated using (public.gos_role() = 'agenzia');

drop policy if exists "agenzia_units" on public.units;
create policy "agenzia_units" on public.units
  for select to authenticated
  using (public.gos_role() = 'agenzia' and stato in ('Disponibile','Opzionata','Riservata'));

drop policy if exists "agenzia_clients" on public.clients;
create policy "agenzia_clients" on public.clients
  for all to authenticated
  using (public.gos_role() = 'agenzia' and created_by = auth.uid())
  with check (public.gos_role() = 'agenzia' and created_by = auth.uid());

drop policy if exists "agenzia_deals" on public.deals;
create policy "agenzia_deals" on public.deals
  for all to authenticated
  using (public.gos_role() = 'agenzia' and created_by = auth.uid())
  with check (public.gos_role() = 'agenzia' and created_by = auth.uid());

drop policy if exists "agenzia_documents" on public.documents;
create policy "agenzia_documents" on public.documents
  for select to authenticated
  using (public.gos_role() = 'agenzia' and condiviso_agenzie);

-- ---------- STORAGE ----------
insert into storage.buckets (id, name, public) values ('documenti','documenti', false)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('condivisi','condivisi', false)
  on conflict (id) do nothing;

drop policy if exists "staff_documenti" on storage.objects;
create policy "staff_documenti" on storage.objects
  for all to authenticated
  using (bucket_id in ('documenti','condivisi') and public.gos_is_staff())
  with check (bucket_id in ('documenti','condivisi') and public.gos_is_staff());

drop policy if exists "agenzie_condivisi" on storage.objects;
create policy "agenzie_condivisi" on storage.objects
  for select to authenticated
  using (bucket_id = 'condivisi' and public.gos_role() = 'agenzia');

-- ---------- REALTIME ----------
do $$ declare t text;
begin
  foreach t in array array['projects','units','clients','agencies','suppliers','deals','tasks','events','documents','profiles'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- ---------- DATI INIZIALI ----------
insert into public.projects (nome, tipo, descrizione, consegna)
select 'Gallery Water Palace', 'residenziale', 'Residenze di lusso - Olbia', '2027'
where not exists (select 1 from public.projects where nome = 'Gallery Water Palace');

insert into public.projects (nome, tipo, descrizione, consegna)
select 'Veridia Residences', 'residenziale', 'Residenze - Olbia', '2027'
where not exists (select 1 from public.projects where nome = 'Veridia Residences');

insert into public.projects (nome, tipo, descrizione, consegna)
select 'EX MACRO', 'acquisizione', 'Capannone Via Singapore (CIPNES) - hub edilizio', ''
where not exists (select 1 from public.projects where nome = 'EX MACRO');
