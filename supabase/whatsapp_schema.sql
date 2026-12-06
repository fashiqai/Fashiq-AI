-- Run this in your Supabase SQL Editor to enable WhatsApp Bot & Flows

create table if not exists public.whatsapp_users (
  wa_id text primary key,
  plan text not null default 'free',
  credits_remaining integer not null default 0,
  free_generations_used integer not null default 0,
  subscription_status text default 'inactive',
  subscription_id text,
  dodo_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.whatsapp_sessions (
  flow_token text primary key,
  wa_id text not null references public.whatsapp_users(wa_id) on delete cascade,
  input_image_url text not null,
  status text not null default 'awaiting_flow',
  prediction_id text,
  output_image_url text,
  config jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_whatsapp_sessions_wa_id on public.whatsapp_sessions(wa_id);
