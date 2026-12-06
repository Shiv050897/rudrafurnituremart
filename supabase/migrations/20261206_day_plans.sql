-- मेरी योजना (day plan): admin, MD and senior carpenter plan their day, tick tasks done,
-- and can attach a reminder (uses the existing reminders table → bell, banner, phone push).
-- Each person manages their own plan; the admin (owner) can see everyone's.
create table if not exists public.day_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  plan_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  title text not null check (char_length(title) between 1 and 200),
  note text check (note is null or char_length(note) <= 300),
  plan_time time,
  status text not null default 'pending' check (status in ('pending', 'done')),
  done_at timestamptz,
  reminder_id uuid references public.reminders(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists day_plans_user_date_idx on public.day_plans(user_id, plan_date);
create index if not exists day_plans_date_idx on public.day_plans(plan_date);
create index if not exists day_plans_pending_idx on public.day_plans(user_id, plan_date) where status = 'pending';
create index if not exists day_plans_reminder_idx on public.day_plans(reminder_id) where reminder_id is not null;

alter table public.day_plans enable row level security;
create policy "own or owner read" on public.day_plans for select to authenticated using (user_id = (select auth.uid()) or (select public.is_owner()));
create policy "own add" on public.day_plans for insert to authenticated with check (user_id = (select auth.uid()) and (select public.is_team()));
create policy "own change" on public.day_plans for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own delete" on public.day_plans for delete to authenticated using (user_id = (select auth.uid()));

-- Undo a marked attendance from the senior carpenter's workshop screen (same today/yesterday rule as marking).
create or replace function public.workshop_clear_attendance(p_worker uuid, p_date date default null) returns jsonb
language plpgsql security definer set search_path = 'public' as $function$
declare today date := (now() at time zone 'Asia/Kolkata')::date; d date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date);
begin
  if not public.is_team() then raise exception 'Not authorized'; end if;
  if public.my_role() = 'senior_carpenter' and d not in (today, today - 1) then
    return jsonb_build_object('ok', false, 'message', 'सिर्फ़ आज या कल की हाज़िरी · Only today or yesterday');
  end if;
  delete from shop_attendance where worker_id = p_worker and work_date = d;
  return jsonb_build_object('ok', true, 'removed', found);
end $function$;
revoke all on function public.workshop_clear_attendance(uuid, date) from public, anon;
grant execute on function public.workshop_clear_attendance(uuid, date) to authenticated;
