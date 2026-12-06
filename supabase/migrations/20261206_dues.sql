-- बकाया (dues) in the daily cash book: what the company owes (we_owe) and what others owe the company (they_owe).
-- Settling a due (full or part) adds the money to the cash book: out for we_owe, in for they_owe.

create table if not exists public.shop_dues (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('we_owe', 'they_owe')),
  party text not null check (char_length(party) between 1 and 120),
  phone text check (phone is null or phone ~ '^[6-9][0-9]{9}$'),
  amount numeric not null check (amount > 0),
  paid numeric not null default 0 check (paid >= 0),
  note text check (note is null or char_length(note) <= 300),
  entry_date date not null default ((now() at time zone 'Asia/Kolkata')::date),
  due_date date,
  settled_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (paid <= amount)
);
create index if not exists shop_dues_open_idx on public.shop_dues(kind, entry_date desc) where settled_at is null;

create table if not exists public.shop_due_payments (
  id uuid primary key default gen_random_uuid(),
  due_id uuid not null references public.shop_dues(id) on delete cascade,
  amount numeric not null check (amount > 0),
  mode text not null default 'cash' check (mode in ('cash', 'upi', 'bank')),
  paid_on date not null default ((now() at time zone 'Asia/Kolkata')::date),
  note text check (note is null or char_length(note) <= 300),
  cash_id uuid references public.shop_cashbook(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists shop_due_payments_due_idx on public.shop_due_payments(due_id);

alter table public.shop_dues enable row level security;
alter table public.shop_due_payments enable row level security;
create policy "team read" on public.shop_dues         for select to authenticated using ((select public.is_admin()));
create policy "team read" on public.shop_due_payments for select to authenticated using ((select public.is_admin()));

create or replace function public.dues_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  return jsonb_build_object(
    'we_owe', (select coalesce(sum(amount - paid), 0) from public.shop_dues where kind = 'we_owe' and settled_at is null),
    'they_owe', (select coalesce(sum(amount - paid), 0) from public.shop_dues where kind = 'they_owe' and settled_at is null),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'party', d.party, 'phone', d.phone, 'amount', d.amount, 'paid', d.paid,
        'left', d.amount - d.paid, 'note', d.note, 'entry_date', d.entry_date, 'due_date', d.due_date, 'settled_at', d.settled_at,
        'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'amount', p.amount, 'mode', p.mode, 'paid_on', p.paid_on, 'note', p.note) order by p.paid_on desc, p.created_at desc), '[]')
                       from public.shop_due_payments p where p.due_id = d.id))
      order by (d.settled_at is not null), coalesce(d.due_date, d.entry_date), d.created_at desc)
      from public.shop_dues d where d.settled_at is null or d.settled_at > now() - interval '60 days'), '[]'::jsonb));
end $$;

create or replace function public.due_save(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid := nullif(p->>'id', '')::uuid; v_amt numeric := round(coalesce(nullif(p->>'amount', '')::numeric, 0), 2);
  v_party text := btrim(coalesce(p->>'party', '')); v_phone text := nullif(right(regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g'), 10), ''); v_paid numeric;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if char_length(v_party) not between 1 and 120 then return jsonb_build_object('ok', false, 'message', 'नाम लिखें · Enter the name'); end if;
  if v_amt <= 0 then return jsonb_build_object('ok', false, 'message', 'रक़म लिखें · Enter the amount'); end if;
  if v_phone is not null and v_phone !~ '^[6-9][0-9]{9}$' then return jsonb_build_object('ok', false, 'message', 'मोबाइल 10 अंकों का · Mobile must be 10 digits'); end if;
  if coalesce(p->>'kind', '') not in ('we_owe', 'they_owe') and v_id is null then return jsonb_build_object('ok', false, 'message', 'देना है या लेना है, चुनें'); end if;
  if v_id is null then
    insert into public.shop_dues(kind, party, phone, amount, note, entry_date, due_date, created_by)
    values (p->>'kind', left(v_party, 120), v_phone, v_amt, nullif(left(btrim(coalesce(p->>'note', '')), 300), ''),
            coalesce(nullif(p->>'entry_date', '')::date, (now() at time zone 'Asia/Kolkata')::date), nullif(p->>'due_date', '')::date, auth.uid())
    returning id into v_id;
  else
    select paid into v_paid from public.shop_dues where id = v_id for update;
    if not found then return jsonb_build_object('ok', false, 'message', 'नहीं मिला · Not found'); end if;
    if v_amt < v_paid then return jsonb_build_object('ok', false, 'message', 'रक़म, चुकाए गए ' || v_paid || ' से कम नहीं हो सकती · Amount cannot be less than already settled'); end if;
    update public.shop_dues set party = left(v_party, 120), phone = v_phone, amount = v_amt, note = nullif(left(btrim(coalesce(p->>'note', '')), 300), ''),
      due_date = nullif(p->>'due_date', '')::date, settled_at = case when paid >= v_amt then coalesce(settled_at, now()) else null end, updated_at = now()
    where id = v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- Pay off (we_owe) or receive (they_owe) all or part of a due; the money goes into the cash book.
create or replace function public.due_settle(p_id uuid, p_amount numeric, p_mode text default 'cash', p_note text default null, p_date date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d public.shop_dues%rowtype; v_amt numeric := round(coalesce(p_amount, 0), 2); v_cash uuid; dt date := coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date);
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if p_mode not in ('cash', 'upi', 'bank') then p_mode := 'cash'; end if;
  select * into d from public.shop_dues where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'नहीं मिला · Not found'); end if;
  if v_amt <= 0 then return jsonb_build_object('ok', false, 'message', 'रक़म लिखें · Enter the amount'); end if;
  if v_amt > d.amount - d.paid + 0.001 then return jsonb_build_object('ok', false, 'message', 'बाक़ी सिर्फ़ ₹' || (d.amount - d.paid) || ' है · More than what is left'); end if;
  if dt > (now() at time zone 'Asia/Kolkata')::date then return jsonb_build_object('ok', false, 'message', 'आगे की तारीख़ नहीं · Date cannot be in the future'); end if;
  insert into public.shop_cashbook(entry_date, direction, category, amount, mode, party, note, created_by)
  values (dt, case d.kind when 'we_owe' then 'out' else 'in' end, case d.kind when 'we_owe' then 'बकाया चुकाया' else 'बकाया मिला' end,
          v_amt, p_mode, left(d.party, 120), left(coalesce(nullif(btrim(p_note), ''), d.note, 'बकाया'), 300), auth.uid())
  returning id into v_cash;
  insert into public.shop_due_payments(due_id, amount, mode, paid_on, note, cash_id, created_by) values (d.id, v_amt, p_mode, dt, nullif(left(btrim(coalesce(p_note, '')), 300), ''), v_cash, auth.uid());
  update public.shop_dues set paid = paid + v_amt, settled_at = case when paid + v_amt >= amount - 0.001 then now() else null end, updated_at = now() where id = d.id;
  return jsonb_build_object('ok', true, 'left', d.amount - d.paid - v_amt);
end $$;

-- Undo a settlement entered by mistake (also removes its cash book line)
create or replace function public.due_payment_undo(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.shop_due_payments%rowtype;
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  select * into p from public.shop_due_payments where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'message', 'नहीं मिला · Not found'); end if;
  if not (public.is_owner() or p.created_by = auth.uid()) then raise exception 'Not authorized'; end if;
  if p.cash_id is not null then delete from public.shop_cashbook where id = p.cash_id; end if;
  delete from public.shop_due_payments where id = p.id;
  update public.shop_dues set paid = greatest(paid - p.amount, 0), settled_at = null, updated_at = now() where id = p.due_id;
  return jsonb_build_object('ok', true);
end $$;

-- Delete a due entered by mistake (only when nothing has been settled on it)
create or replace function public.due_delete(p_id uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Not authorized'; end if;
  if exists (select 1 from public.shop_due_payments where due_id = p_id) then
    return jsonb_build_object('ok', false, 'message', 'इसमें भुगतान दर्ज है — पहले उसे हटाएँ · Undo its payments first');
  end if;
  delete from public.shop_dues where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

revoke all on function public.dues_list(), public.due_save(jsonb), public.due_settle(uuid, numeric, text, text, date), public.due_payment_undo(uuid), public.due_delete(uuid) from public, anon;
grant execute on function public.dues_list(), public.due_save(jsonb), public.due_settle(uuid, numeric, text, text, date), public.due_payment_undo(uuid), public.due_delete(uuid) to authenticated;
