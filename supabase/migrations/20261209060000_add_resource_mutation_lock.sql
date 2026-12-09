alter table public.vault_resource_storage_locations
  add column mutation_lock_token uuid,
  add column mutation_lock_expires_at timestamptz;

create or replace function public.acquire_resource_mutation_lock(
  p_resource_id uuid,
  p_lock_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_acquired boolean;
begin
  update public.vault_resource_storage_locations
  set
    mutation_lock_token = p_lock_token,
    mutation_lock_expires_at = clock_timestamp() + interval '2 minutes',
    updated_at = now()
  where resource_id = p_resource_id
    and storage_role = 'primary'
    and (
      mutation_lock_token is null
      or mutation_lock_expires_at < clock_timestamp()
    );

  v_acquired := found;
  return v_acquired;
end;
$$;

create or replace function public.release_resource_mutation_lock(
  p_resource_id uuid,
  p_lock_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_released boolean;
begin
  update public.vault_resource_storage_locations
  set
    mutation_lock_token = null,
    mutation_lock_expires_at = null,
    updated_at = now()
  where resource_id = p_resource_id
    and storage_role = 'primary'
    and mutation_lock_token = p_lock_token;

  v_released := found;
  return v_released;
end;
$$;

revoke all on function public.acquire_resource_mutation_lock(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.release_resource_mutation_lock(uuid, uuid)
  from public, anon, authenticated;

grant execute on function public.acquire_resource_mutation_lock(uuid, uuid)
  to service_role;
grant execute on function public.release_resource_mutation_lock(uuid, uuid)
  to service_role;