create table public.kitchen_checkouts (
  order_id text primary key check (order_id ~ '^order_[A-Za-z0-9]+$'),
  created_at timestamptz not null default now(),
  name text not null check (length(name) between 2 and 80),
  phone text not null check (phone ~ '^[6-9][0-9]{9}$'),
  address text not null check (length(address) between 8 and 500),
  haleem integer not null check (haleem between 0 and 20),
  biryani integer not null check (biryani between 0 and 20),
  amount_paise integer not null check (
    amount_paise > 0 and amount_paise = haleem * 19000 + biryani * 29000
  )
);
alter table public.kitchen_checkouts enable row level security;
revoke all on public.kitchen_checkouts from public, anon, authenticated;
grant select, insert, delete on public.kitchen_checkouts to service_role;
create index kitchen_checkouts_created on public.kitchen_checkouts(created_at);

-- Only called after a signed webhook or an authenticated payment lookup.
create function public.confirm_kitchen_payment(p_order text, p_payment text, p_amount integer)
returns boolean language plpgsql security invoker set search_path = ''
as $$
declare
  pending public.kitchen_checkouts%rowtype;
begin
  select * into pending from public.kitchen_checkouts where order_id=p_order for update;
  if not found then
    return exists (select 1 from public.haleem_orders
      where order_id=p_order and payment_id=p_payment and amount_paise=p_amount);
  end if;
  if p_amount is distinct from pending.amount_paise then
    raise exception 'Payment total mismatch';
  end if;
  insert into public.haleem_orders
    (order_id,payment_id,amount_paise,name,phone,address,haleem,biryani,needs_review)
  values (p_order,p_payment,p_amount,pending.name,pending.phone,pending.address,
          pending.haleem,pending.biryani,false);
  delete from public.kitchen_checkouts where order_id=p_order;
  return true;
end;
$$;
revoke all on function public.confirm_kitchen_payment(text,text,integer) from public, anon, authenticated;
grant execute on function public.confirm_kitchen_payment(text,text,integer) to service_role;
