-- 建立 PWA Web Push 訂閱資料表（用於 iPhone / 桌面待辦事項每日推播提醒）
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_push_subscriptions_enabled
  on public.push_subscriptions (enabled)
  where enabled = true;

-- 允許專案現有 anon key 讀寫推播訂閱（與其他旅程資料表權限模式一致）
alter table public.push_subscriptions enable row level security;

drop policy if exists "Allow all access to push_subscriptions" on public.push_subscriptions;
create policy "Allow all access to push_subscriptions"
  on public.push_subscriptions
  for all
  using (true)
  with check (true);
