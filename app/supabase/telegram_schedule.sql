-- Looks every 5 minutes for reports to send, and only calls the server function when there is one.
-- Replace PROJECT_REF first. Safe to run again: the schedule keeps its name.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule('stampin-telegram-reports', '*/5 * * * *', $$
  select net.http_post(url := 'https://PROJECT_REF.supabase.co/functions/v1/telegram', body := '{"action": "reports"}'::jsonb, timeout_milliseconds := 60000)
  where exists (select 1 from private.telegram_ready())
$$);
