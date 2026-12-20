begin;

create table public.haleem_orders (
  payment_id text primary key check (payment_id ~ '^pay_[A-Za-z0-9]+$'),
  order_id text not null unique check (order_id ~ '^order_[A-Za-z0-9]+$'),
  created_at timestamptz not null default now(),
  amount_paise integer not null check (amount_paise > 0),
  payment_status text not null default 'paid' check (payment_status = 'paid'),
  name text,
  phone text,
  email text,
  address text,
  haleem integer check (haleem >= 0),
  biryani integer check (biryani >= 0),
  needs_review boolean not null default true,
  check (needs_review or (haleem is not null and biryani is not null
    and haleem + biryani > 0 and amount_paise = haleem * 19000 + biryani * 29000))
);

alter table public.haleem_orders enable row level security;
revoke all on public.haleem_orders from public, anon, authenticated;
grant select on public.haleem_orders to authenticated;
grant insert, select on public.haleem_orders to service_role;

create function public.is_haleem_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from auth.users
    where id = (select auth.uid())
      and lower(email) = 'mdsohel46940@gmail.com'
      and email_confirmed_at is not null
      and not is_anonymous
  );
$$;

revoke all on function public.is_haleem_admin() from public, anon, authenticated;
grant execute on function public.is_haleem_admin() to authenticated;
create policy kitchen_reads_orders on public.haleem_orders for select
  to authenticated using ((select public.is_haleem_admin()));

create index haleem_orders_recent on public.haleem_orders (created_at desc);
commit;
