-- Exchange: pay part or all of a bill with a credit note, and give back any difference.
--
-- invoices.store_credit is the part of the bill paid by a credit note (invoices.store_credit_note
-- holds its number), so cash + upi + credit + store_credit = total.
-- vh_create_bill_with_credit saves the bill (create_bill) and uses the credit note in one
-- transaction. If the note is worth more than the bill, the difference can go back to the
-- customer in cash or UPI; it counts as used from the note.
--
-- Books: the bill posts Dr Customer Credits for store_credit (instead of the till counting it as
-- cash). Money given back posts Dr Customer Credits, Cr Cash / Bank on the day of the exchange.
-- Credit notes used the old way (Counter > "Use against a bill") keep their Dr Customer Credits,
-- Cr Cash entry.
--
-- Deleting a bill paid with a credit note puts the amount back on the note. Money given back
-- stays as given.
--
-- BEFORE RUNNING, snapshot what this touches:
--   create schema if not exists backup_20261205;
--   create table backup_20261205.credit_notes as table public.credit_notes;
--   create table backup_20261205.transactions as table public.transactions;
--   create table backup_20261205.transaction_lines as table public.transaction_lines;
--   create table backup_20261205.function_defs as
--     select p.proname, pg_get_functiondef(p.oid) as definition
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--     where n.nspname = 'public' and p.proname in ('write_invoice_ledger', 'write_credit_note_ledger', 'get_public_bill');
--
-- Needs goods_return.sql. Safe to run more than once. Existing bills get store_credit 0, so their
-- ledger entries do not change.

begin;

alter table public.invoices
  add column if not exists store_credit bigint not null default 0,
  add column if not exists store_credit_note text;

create or replace function public.write_invoice_ledger(bill public.invoices)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  txn_id bigint;
  gst_rate constant numeric := 0.05;
  non_sale numeric := bill_non_sale_amount(to_jsonb(bill) -> 'products');
  sale numeric := coalesce(bill.total, 0) - non_sale;
  gst numeric := round(sale - sale / (1 + gst_rate), 2);
  returned_due numeric := bill_returned_due(bill.id, bill.date);
begin
  insert into transactions (date, description, reference_id, reference_table)
    values (bill.date, 'Sale to ' || coalesce(nullif(btrim(bill."customerName"), ''), 'Unknown'), bill.id, 'invoices')
    returning id into txn_id;

  insert into transaction_lines (transaction_id, account_id, debit, credit)
  select txn_id, c.id, greatest(v.amount, 0), greatest(-v.amount, 0)
  from (values
    ('Cash', coalesce(bill.cash, 0)::numeric),
    ('Bank', coalesce(bill.upi, 0)::numeric),
    ('Customer Credits', coalesce(bill.store_credit, 0)::numeric),
    ('Accounts Receivable', coalesce(bill.credit, 0)::numeric + returned_due - non_sale),
    ('Sales Revenue', -(sale - gst)),
    ('GST Output', -gst)
  ) as v(account, amount)
  join chart_of_accounts c on c.name = v.account
  where v.amount <> 0;
end;
$$;

revoke all on function public.write_invoice_ledger(public.invoices) from public, anon, authenticated;

-- Uses at the till ("on_bill") are already in the bill's entry; only money given back is posted here
create or replace function public.write_credit_note_ledger(n public.credit_notes)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  gst numeric := round(n.amount - n.amount / 1.05, 2);
  store numeric := n.amount - n.refund_cash - n.refund_upi - n.refund_due;
  use_row jsonb;
  back_cash numeric;
  back_upi numeric;
begin
  perform _post_entry(
    n.created_at,
    'Return from ' || coalesce(nullif(btrim(n.customer_name), ''), 'customer') || ' (' || n.token || ')',
    'credit_notes', n.id::text,
    jsonb_build_array(
      jsonb_build_object('account', 'Sales Revenue', 'amount', n.amount - gst),
      jsonb_build_object('account', 'GST Output', 'amount', gst),
      jsonb_build_object('account', 'Cash', 'amount', -n.refund_cash),
      jsonb_build_object('account', 'Bank', 'amount', -n.refund_upi),
      jsonb_build_object('account', 'Accounts Receivable', 'amount', -n.refund_due),
      jsonb_build_object('account', 'Customer Credits', 'amount', -store)
    )
  );

  for use_row in select value from jsonb_array_elements(coalesce(n.redemptions, '[]'::jsonb)) loop
    if coalesce((use_row ->> 'on_bill')::boolean, false) then
      back_cash := coalesce((use_row ->> 'change_cash')::numeric, 0);
      back_upi := coalesce((use_row ->> 'change_upi')::numeric, 0);
      continue when back_cash + back_upi = 0;
      perform _post_entry(
        coalesce((use_row ->> 'at')::timestamptz, n.created_at),
        'Exchange difference given back on ' || n.token || ' (bill ' || coalesce(use_row ->> 'bill_no', '') || ')',
        'credit_notes', n.id::text,
        jsonb_build_array(
          jsonb_build_object('account', 'Customer Credits', 'amount', back_cash + back_upi),
          jsonb_build_object('account', 'Cash', 'amount', -back_cash),
          jsonb_build_object('account', 'Bank', 'amount', -back_upi)
        )
      );
    else
      perform _post_entry(
        coalesce((use_row ->> 'at')::timestamptz, n.created_at),
        'Credit note ' || n.token || ' used on bill ' || coalesce(use_row ->> 'bill_no', ''),
        'credit_notes', n.id::text,
        jsonb_build_array(
          jsonb_build_object('account', 'Customer Credits', 'amount', (use_row ->> 'amount')::numeric),
          jsonb_build_object('account', 'Cash', 'amount', -(use_row ->> 'amount')::numeric)
        )
      );
    end if;
  end loop;
end;
$$;

revoke all on function public.write_credit_note_ledger(public.credit_notes) from public, anon, authenticated;

-- store_credit is only set by vh_create_bill_with_credit, and never changes afterwards
create or replace function public.guard_store_credit_invoice()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if coalesce(new.store_credit, 0) <> 0 and current_setting('vh.store_credit_ok', true) is distinct from 'on' then
      raise exception 'A credit note can only be used on a bill from the till' using errcode = 'P0001';
    end if;
  elsif new.store_credit is distinct from old.store_credit or new.store_credit_note is distinct from old.store_credit_note then
    raise exception 'Bill % was paid with credit note %, which cannot be changed', old.id, old.store_credit_note
      using errcode = 'P0001';
  end if;
  if coalesce(new.store_credit, 0) > coalesce(new.total, 0) then
    raise exception 'Bill % total cannot go below the % paid by credit note %', new.id, new.store_credit, new.store_credit_note
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists tr_invoices_guard_store_credit on public.invoices;
create trigger tr_invoices_guard_store_credit
  before insert or update on public.invoices
  for each row execute function public.guard_store_credit_invoice();

-- A deleted bill gives its credit note amount back; money already given back stays used
create or replace function public.release_bill_store_credit()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  n public.credit_notes;
  kept jsonb := '[]'::jsonb;
  use_row jsonb;
  freed bigint := 0;
begin
  if coalesce(old.store_credit, 0) = 0 or old.store_credit_note is null then
    return old;
  end if;

  select * into n from public.credit_notes where token = old.store_credit_note for update;
  if not found then
    return old;
  end if;

  for use_row in select value from jsonb_array_elements(coalesce(n.redemptions, '[]'::jsonb)) loop
    if coalesce((use_row ->> 'on_bill')::boolean, false)
       and (use_row ->> 'invoice_date')::timestamptz = old.date then
      freed := freed + coalesce((use_row ->> 'amount')::bigint, 0);
      if coalesce((use_row ->> 'change_cash')::bigint, 0) + coalesce((use_row ->> 'change_upi')::bigint, 0) > 0 then
        kept := kept || (use_row || jsonb_build_object('amount', 0, 'bill_deleted', true));
      end if;
    else
      kept := kept || use_row;
    end if;
  end loop;

  if freed > 0 then
    update public.credit_notes set
      redeemed = redeemed - freed,
      redemptions = kept,
      status = case when status = 'void' then status else 'open' end,
      version = version + 1,
      updated_at = now()
    where id = n.id;
  end if;
  return old;
end;
$$;

drop trigger if exists tr_invoices_release_store_credit on public.invoices;
create trigger tr_invoices_release_store_credit
  after delete on public.invoices
  for each row execute function public.release_bill_store_credit();

-- p_bill is what create_bill takes, with store_credit set to the amount the note pays.
-- p_change_cash / p_change_upi: what is left on the note that goes back to the customer now.
create or replace function public.vh_create_bill_with_credit(
  p_bill jsonb,
  p_note_id uuid,
  p_change_cash bigint default 0,
  p_change_upi bigint default 0
)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  n public.credit_notes;
  saved public.credit_notes;
  apply_amount bigint := coalesce(nullif(p_bill ->> 'store_credit', '')::numeric, 0)::bigint;
  change_cash bigint := coalesce(p_change_cash, 0);
  change_upi bigint := coalesce(p_change_upi, 0);
  balance bigint;
  result jsonb;
begin
  if auth.role() <> 'authenticated' then
    raise exception 'Not signed in';
  end if;
  -- A retried save gets the bill that was already saved, without using the note twice
  if exists (select 1 from public.invoices where date = (p_bill ->> 'date')::timestamptz) then
    return public.create_bill(p_bill);
  end if;
  if apply_amount <= 0 then
    raise exception 'Nothing is being paid with the credit note';
  end if;
  if change_cash < 0 or change_upi < 0 then
    raise exception 'Money given back cannot be negative';
  end if;

  select * into n from public.credit_notes where id = p_note_id for update;
  if not found then
    raise exception 'Credit note not found' using errcode = 'P0002';
  end if;
  if n.status <> 'open' then
    raise exception '% is %, so it cannot be used', n.token, case n.status when 'void' then 'deleted' else 'already used' end;
  end if;

  balance := n.amount - n.refund_cash - n.refund_upi - n.refund_due - n.redeemed;
  if apply_amount + change_cash + change_upi > balance then
    raise exception 'Only % is left on %', balance, n.token;
  end if;

  perform set_config('vh.store_credit_ok', 'on', true);
  result := public.create_bill(p_bill || jsonb_build_object('store_credit_note', n.token));
  perform set_config('vh.store_credit_ok', 'off', true);

  update public.credit_notes set
    redeemed = redeemed + apply_amount + change_cash + change_upi,
    redemptions = coalesce(redemptions, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'bill_no', (result -> 'invoice' ->> 'id')::bigint,
      'invoice_date', result -> 'invoice' ->> 'date',
      'amount', apply_amount,
      'change_cash', change_cash,
      'change_upi', change_upi,
      'at', now(),
      'on_bill', true
    )),
    status = case when balance - apply_amount - change_cash - change_upi > 0 then 'open' else 'used' end,
    version = version + 1,
    updated_at = now()
  where id = n.id
  returning * into saved;

  return result || jsonb_build_object('note', to_jsonb(saved));
end;
$$;

revoke all on function public.vh_create_bill_with_credit(jsonb, uuid, bigint, bigint) from public, anon;
grant execute on function public.vh_create_bill_with_credit(jsonb, uuid, bigint, bigint) to authenticated;

-- The shared bill page shows what a credit note paid (same as bill_links.sql plus two fields)
create or replace function public.get_public_bill(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_bill public.invoices;
  v_key text;
  v_shop jsonb;
  v_payments jsonb;
  v_customer_due bigint := 0;
  v_due_bills int := 0;
begin
  if p_code is null or p_code !~ '^[A-Za-z0-9]{8,32}$' then
    return null;
  end if;

  select * into v_bill from public.invoices i where i.share_code = p_code;
  if v_bill.id is null then
    return null;
  end if;

  select jsonb_build_object(
    'shop_name', max(s.value #>> '{}') filter (where s.key = 'shop_name'),
    'tagline', max(s.value #>> '{}') filter (where s.key = 'tagline'),
    'phone', max(s.value #>> '{}') filter (where s.key = 'phone'),
    'upi_id', max(s.value #>> '{}') filter (where s.key = 'upi_id'),
    'whatsapp', max(s.value #>> '{}') filter (where s.key = 'whatsapp'),
    'wa_channel', max(s.value #>> '{}') filter (where s.key = 'wa_channel')
  ) into v_shop
  from public.shop_settings s
  where s.key in ('shop_name', 'tagline', 'phone', 'upi_id', 'whatsapp', 'wa_channel');

  if to_regclass('public.credit_payments') is not null then
    execute $q$
      select coalesce(jsonb_agg(jsonb_build_object('amount', p.amount, 'method', p.method, 'paid_on', p.paid_on) order by p.paid_on, p.created_at), '[]'::jsonb)
      from public.credit_payments p
      where p.invoice_id = $1 and p.invoice_date = $2
    $q$ into v_payments using v_bill.id, v_bill.date;
  end if;

  v_key := public.vh_customer_key(v_bill."customerName", v_bill."customerNumber");
  if coalesce(v_bill.credit, 0) > 0 and v_key like 'phone:%' then
    select coalesce(sum(i.credit), 0), count(*) into v_customer_due, v_due_bills
    from public.invoices i
    where i.credit > 0
      and public.vh_customer_key(i."customerName", i."customerNumber") = v_key;
  end if;

  return jsonb_build_object(
    'shop', coalesce(v_shop, '{}'::jsonb),
    'bill', jsonb_build_object(
      'id', v_bill.id,
      'date', v_bill.date,
      'customer_name', v_bill."customerName",
      'phone_last4', nullif(right(regexp_replace(coalesce(v_bill."customerNumber", ''), '\D', '', 'g'), 4), ''),
      'products', v_bill.products,
      'total', v_bill.total,
      'cash', coalesce(v_bill.cash, 0),
      'upi', coalesce(v_bill.upi, 0),
      'credit', coalesce(v_bill.credit, 0),
      'store_credit', coalesce(v_bill.store_credit, 0),
      'store_credit_note', v_bill.store_credit_note,
      'note', v_bill.note
    ),
    'payments', coalesce(v_payments, '[]'::jsonb),
    'customer_due', v_customer_due,
    'due_bills', v_due_bills
  );
end;
$$;

revoke all on function public.get_public_bill(text) from public;
grant execute on function public.get_public_bill(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
