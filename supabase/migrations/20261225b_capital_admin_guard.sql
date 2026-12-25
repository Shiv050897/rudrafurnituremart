-- Enforce Admin-only write access for Business Capital (site_settings key 'rfm_capital_v1').
-- All authenticated team roles (admin, staff, senior_carpenter) can READ it so every
-- analytics view runs above capital as base, while only Admin/Owner can modify or delete it.

create or replace function public.rfm_guard_capital_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (tg_op = 'DELETE' and old.key = 'rfm_capital_v1')
     or (tg_op in ('INSERT', 'UPDATE') and new.key = 'rfm_capital_v1')
     or (tg_op = 'UPDATE' and old.key = 'rfm_capital_v1') then
    if not (coalesce(public.is_owner(), false) or coalesce(public.my_role(), '') = 'admin') then
      raise exception 'Only Admin can modify business capital (rfm_capital_v1)';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_guard_capital_write on public.site_settings;
create trigger trg_guard_capital_write
  before insert or update or delete on public.site_settings
  for each row
  execute function public.rfm_guard_capital_write();
