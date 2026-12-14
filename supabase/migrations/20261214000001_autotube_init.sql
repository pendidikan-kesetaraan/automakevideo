-- ==============================================================================
-- AutoTube Studio — Initial Supabase Schema (Postgres + RLS + Storage + Realtime)
-- Zero-VPS, Zero-Google-Cloud Cloud Edition
-- ==============================================================================

create extension if not exists pgcrypto;

-- 1. Helper trigger for updated_at (safe search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- 2. Main table: video_projects
create table if not exists public.video_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  topic text not null,
  aspect_ratio text not null default '9:16' check (aspect_ratio in ('9:16', '16:9')),
  visual_style text not null default 'cinematic' check (visual_style in ('cinematic', 'stopmotion', 'educational')),
  voice text not null default 'id-ID-ArdiNeural',
  speech_rate integer not null default 0 check (speech_rate between -35 and 45),
  duration_target integer not null default 60 check (duration_target between 15 and 300),
  bgm_track text not null default 'lofi_chill',
  bgm_volume double precision not null default 0.22 check (bgm_volume >= 0 and bgm_volume <= 1),
  language text not null default 'id',
  status text not null default 'queued' check (status in ('queued', 'processing', 'ready', 'failed')),
  stage text not null default 'queued',
  progress integer not null default 0 check (progress between 0 and 100),
  status_message text not null default 'Menunggu antrean render cloud (GitHub Actions)...',
  title text not null default '',
  description text not null default '',
  tags jsonb not null default '[]'::jsonb,
  hashtags jsonb not null default '[]'::jsonb,
  category text not null default 'Education',
  visibility text not null default 'private' check (visibility in ('public', 'unlisted', 'private')),
  script_json jsonb,
  video_url text not null default '',
  thumbnail_url text not null default '',
  subtitle_url text not null default '',
  duration_seconds double precision not null default 0,
  file_size_mb double precision not null default 0,
  resolution text not null default '',
  publish_status text not null default 'not_ready' check (
    publish_status in ('not_ready', 'ready', 'uploading', 'queued_zapier_free', 'queued_webhook', 'publish_requested', 'published', 'failed')
  ),
  publish_channel text not null default '',
  publish_progress integer not null default 0 check (publish_progress between 0 and 100),
  youtube_url text not null default '',
  youtube_video_id text not null default '',
  auto_publish boolean not null default false,
  batch_id text not null default '',
  error_message text not null default '',
  logs jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Performance indexes (RLS columns + sorting + worker queue polling)
create index if not exists video_projects_user_created_idx on public.video_projects (user_id, created_at desc);
create index if not exists video_projects_status_created_idx on public.video_projects (status, created_at asc);
create index if not exists video_projects_batch_id_idx on public.video_projects (batch_id) where batch_id <> '';
create index if not exists video_projects_publish_status_idx on public.video_projects (publish_status) where publish_status in ('publish_requested', 'queued_zapier_free');

drop trigger if exists trg_video_projects_updated_at on public.video_projects;
create trigger trg_video_projects_updated_at
  before update on public.video_projects
  for each row execute function public.set_updated_at();

-- 3. Per-user Studio Settings (Zero-GCP publish URLs & preferences — API secrets stay in Edge/GitHub Secrets!)
create table if not exists public.studio_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  default_publish_channel text not null default 'zapier_sheets' check (
    default_publish_channel in ('zapier_sheets', 'zapier_webhook', 'agent_mcp')
  ),
  google_sheets_bridge_url text not null default '',
  zapier_webhook_url text not null default '',
  youtube_channel_name text not null default '',
  youtube_channel_handle text not null default '',
  preferred_voice text not null default 'id-ID-ArdiNeural',
  preferred_aspect_ratio text not null default '9:16' check (preferred_aspect_ratio in ('9:16', '16:9')),
  preferred_visual_style text not null default 'cinematic',
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_studio_settings_updated_at on public.studio_settings;
create trigger trg_studio_settings_updated_at
  before update on public.studio_settings
  for each row execute function public.set_updated_at();

-- 4. Enable Row Level Security & explicit least-privilege grants
alter table public.video_projects enable row level security;
alter table public.studio_settings enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.video_projects to authenticated;
grant select, insert, update, delete on public.studio_settings to authenticated;

-- RLS policies for video_projects (using cached (select auth.uid()) pattern)
drop policy if exists "video_projects_select_own" on public.video_projects;
create policy "video_projects_select_own"
  on public.video_projects for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "video_projects_insert_own" on public.video_projects;
create policy "video_projects_insert_own"
  on public.video_projects for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "video_projects_update_own" on public.video_projects;
create policy "video_projects_update_own"
  on public.video_projects for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "video_projects_delete_own" on public.video_projects;
create policy "video_projects_delete_own"
  on public.video_projects for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- RLS policies for studio_settings
drop policy if exists "studio_settings_select_own" on public.studio_settings;
create policy "studio_settings_select_own"
  on public.studio_settings for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "studio_settings_insert_own" on public.studio_settings;
create policy "studio_settings_insert_own"
  on public.studio_settings for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "studio_settings_update_own" on public.studio_settings;
create policy "studio_settings_update_own"
  on public.studio_settings for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 5. Supabase Storage Bucket for rendered MP4, Thumbnails, Subtitles, and Custom BGM
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'autotube-media',
  'autotube-media',
  true,
  104857600,
  array['video/mp4', 'image/jpeg', 'image/png', 'audio/mpeg', 'text/plain']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "autotube_media_public_read" on storage.objects;
create policy "autotube_media_public_read"
  on storage.objects for select
  to public
  using (bucket_id = 'autotube-media');

-- Authenticated users can upload/upsert/delete custom BGM inside their own folder bgm/<user_id>/*
drop policy if exists "autotube_media_user_bgm_insert" on storage.objects;
create policy "autotube_media_user_bgm_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'autotube-media'
    and (storage.foldername(name))[1] = 'bgm'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists "autotube_media_user_bgm_update" on storage.objects;
create policy "autotube_media_user_bgm_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'autotube-media'
    and (storage.foldername(name))[1] = 'bgm'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'autotube-media'
    and (storage.foldername(name))[1] = 'bgm'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

drop policy if exists "autotube_media_user_bgm_delete" on storage.objects;
create policy "autotube_media_user_bgm_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'autotube-media'
    and (storage.foldername(name))[1] = 'bgm'
    and (storage.foldername(name))[2] = (select auth.uid())::text
  );

-- 6. Enable Realtime updates for live pipeline progress in dashboard
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'video_projects'
  ) then
    alter publication supabase_realtime add table public.video_projects;
  end if;
end $$;
