-- Notifiche push: iscrizioni dei dispositivi e invio giornaliero
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists "iscrizioni proprie" on public.push_subscriptions;
create policy "iscrizioni proprie" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  if exists (select 1 from cron.job where jobname = 'avvisi-giornalieri') then
    perform cron.unschedule('avvisi-giornalieri');
  end if;
end $$;

-- ogni mattina alle 06:30 UTC (07:30 italiane) chiama la funzione avvisi
select cron.schedule(
  'avvisi-giornalieri',
  '30 6 * * *',
  $cmd$ select net.http_post(
    url := 'https://qtfyjkctpmebpwpzbzax.supabase.co/functions/v1/avvisi?key=TOKEN_SEGRETO_NEI_SEGRETI_SUPABASE',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := '{}'::jsonb
  ) $cmd$
);

select jobname, schedule, active from cron.job where jobname = 'avvisi-giornalieri';
