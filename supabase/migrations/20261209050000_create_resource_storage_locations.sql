create table if not exists public.vault_resource_storage_locations (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null
    references public.vault_learning_resources(id) on delete cascade,
  storage_role text not null
    check (storage_role in ('primary', 'backup')),
  connection_user_id uuid
    references auth.users(id) on delete set null,
  drive_file_id text not null,
  mime_type text not null default 'application/json',
  content_sha256 text,
  status text not null default 'pending'
    check (status in ('pending', 'ready', 'failed', 'reconnect_required')),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vault_resource_storage_locations_resource_role_unique
    unique (resource_id, storage_role),
  constraint vault_resource_storage_locations_connection_file_unique
    unique (connection_user_id, drive_file_id)
);

create index if not exists vault_resource_storage_locations_connection_idx
  on public.vault_resource_storage_locations (connection_user_id);

alter table public.vault_resource_storage_locations enable row level security;

revoke all on table public.vault_resource_storage_locations
  from anon, authenticated;

grant all on table public.vault_resource_storage_locations
  to service_role;

comment on table public.vault_resource_storage_locations is
  'Server-managed Google Drive locations for Vault learning resources. Access requires resource authorization before server-side lookup.';
