create table if not exists public.vault_google_drive_connections (
  user_id uuid primary key references auth.users(id) on delete cascade,
  google_account_id text not null,
  google_email text,
  encrypted_refresh_token text,
  token_encryption_version smallint not null default 1,
  vault_folder_id text,
  status text not null default 'connected'
    check (status in ('connected', 'reconnect_required', 'disconnected')),
  connected_at timestamptz,
  last_verified_at timestamptz,
  disconnected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vault_google_drive_disconnected_token_check
    check (status <> 'disconnected' or encrypted_refresh_token is null)
);

create index if not exists vault_google_drive_connections_account_idx
  on public.vault_google_drive_connections (google_account_id);

alter table public.vault_google_drive_connections enable row level security;

revoke all on table public.vault_google_drive_connections
  from anon, authenticated;

grant all on table public.vault_google_drive_connections
  to service_role;

comment on table public.vault_google_drive_connections is
  'Server-managed Google Drive OAuth connections. Refresh tokens are encrypted at rest; browser roles have no table access.';