-- Who saved each bill, for the bill's payment history.
--
-- New bills get the signed-in staff email automatically (create_bill only inserts the columns
-- the app sends). Old bills stay empty: the column is added first and the default set after,
-- so existing rows are not filled with whoever runs this.
--
-- BEFORE RUNNING, snapshot what this touches:
--   create schema if not exists backup_20261205b;
--   create table backup_20261205b.invoices as table public.invoices;
--
-- Safe to run more than once.

alter table public.invoices add column if not exists billed_by text;
alter table public.invoices alter column billed_by set default (auth.jwt() ->> 'email');
