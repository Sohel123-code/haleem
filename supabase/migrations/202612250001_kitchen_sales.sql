create table public.kitchen_sales (
  sale_day date not null,
  dish text not null check (dish in ('haleem', 'biryani')),
  sold integer not null check (sold >= 0),
  unit_price integer not null check (unit_price > 0),
  primary key (sale_day, dish)
);

alter table public.kitchen_sales enable row level security;
revoke all on public.kitchen_sales from public, anon, authenticated;

-- Only the kitchen admin can read totals or adjust one delivered portion at a time.
create function public.kitchen_accounts(
  p_dish text default null, p_delta integer default 0, p_day date default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  today date := (now() at time zone 'Asia/Kolkata')::date;
  prices jsonb := '{"haleem":150,"biryani":250}';
  result jsonb;
begin
  if public.is_haleem_admin() is not true then
    raise insufficient_privilege;
  end if;

  if p_dish is not null then
    if p_day is distinct from today or p_delta is null or p_delta not in (-1, 1)
       or p_dish not in ('haleem', 'biryani') then
      raise exception 'Invalid sale or stale date';
    end if;

    if p_delta = 1 then
      insert into public.kitchen_sales as s (sale_day, dish, sold, unit_price)
      values (today, p_dish, 1, (prices ->> p_dish)::int)
      on conflict (sale_day, dish) do update set sold = s.sold + 1;
    else
      update public.kitchen_sales set sold = sold - 1
      where sale_day = today and dish = p_dish and sold > 0;
    end if;
  end if;

  select jsonb_build_object(
    'day', today, 'prices', prices,
    'haleem', coalesce(sum(sold) filter (where sale_day = today and dish = 'haleem'), 0),
    'biryani', coalesce(sum(sold) filter (where sale_day = today and dish = 'biryani'), 0),
    'today', coalesce(sum(sold::bigint * unit_price) filter (where sale_day = today), 0),
    'total', coalesce(sum(sold::bigint * unit_price), 0)
  ) into result from public.kitchen_sales;
  return result;
end;
$$;

revoke all on function public.kitchen_accounts(text, integer, date) from public, anon, authenticated;
grant execute on function public.kitchen_accounts(text, integer, date) to authenticated;
