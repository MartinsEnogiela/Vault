create table public.vault_learning_resources (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete restrict,
  ownership_type text not null check (ownership_type in ('personal', 'group')),
  owner_id uuid references auth.users(id) on delete restrict,
  home_group_id uuid references public.vault_groups(id) on delete cascade,
  resource_type text not null check (resource_type in ('flashcard_deck', 'question', 'question_set')),
  title text not null check (length(btrim(title)) > 0),
  description text not null default '',
  learning_stage text,
  source_type text not null default 'manual'
    check (source_type in ('manual', 'anki', 'csv', 'tsv', 'ai_paste', 'ocr', 'assessment_import', 'imported')),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vault_learning_resources_ownership_check check (
    (ownership_type = 'personal' and owner_id is not null and home_group_id is null and owner_id = created_by)
    or (ownership_type = 'group' and owner_id is null and home_group_id is not null)
  )
);

create index vault_learning_resources_owner_idx on public.vault_learning_resources(owner_id, updated_at desc) where ownership_type = 'personal';
create index vault_learning_resources_home_group_idx on public.vault_learning_resources(home_group_id, updated_at desc) where ownership_type = 'group';
create index vault_learning_resources_type_idx on public.vault_learning_resources(resource_type, created_at desc);

create table public.vault_resource_group_shares (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.vault_learning_resources(id) on delete cascade,
  group_id uuid not null references public.vault_groups(id) on delete cascade,
  shared_by uuid not null references auth.users(id) on delete restrict,
  shared_at timestamptz not null default now(),
  constraint vault_resource_group_shares_unique unique (resource_id, group_id)
);
create index vault_resource_group_shares_group_idx on public.vault_resource_group_shares(group_id, shared_at desc);
create index vault_resource_group_shares_resource_idx on public.vault_resource_group_shares(resource_id);

create table public.vault_saved_resources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  resource_id uuid references public.vault_learning_resources(id) on delete set null,
  saved_title text not null check (length(btrim(saved_title)) > 0),
  saved_resource_type text not null check (saved_resource_type in ('flashcard_deck', 'question', 'question_set')),
  saved_at timestamptz not null default now(),
  constraint vault_saved_resources_unique unique (user_id, resource_id)
);
create index vault_saved_resources_user_idx on public.vault_saved_resources(user_id, saved_at desc);

create or replace function private.guard_vault_learning_resource_ownership()
returns trigger language plpgsql security invoker set search_path = '' as $function$
begin
  if new.created_by is distinct from old.created_by
     or new.ownership_type is distinct from old.ownership_type
     or new.owner_id is distinct from old.owner_id
     or new.home_group_id is distinct from old.home_group_id then
    raise exception 'Resource ownership cannot be changed after creation';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.guard_vault_learning_resource_ownership() from public, anon, authenticated;
create trigger vault_learning_resources_ownership_guard before update on public.vault_learning_resources
for each row execute function private.guard_vault_learning_resource_ownership();

alter table public.vault_learning_resources enable row level security;
alter table public.vault_resource_group_shares enable row level security;
alter table public.vault_saved_resources enable row level security;

create policy "Users can view resources they own or can access through groups" on public.vault_learning_resources
for select to authenticated using (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (select private.is_group_member(home_group_id)))
  or exists (select 1 from public.vault_resource_group_shares s where s.resource_id = vault_learning_resources.id and (select private.is_group_member(s.group_id)))
);
create policy "Users can create personal or group resources" on public.vault_learning_resources
for insert to authenticated with check (
  created_by = (select auth.uid()) and (
    (ownership_type = 'personal' and owner_id = (select auth.uid()) and home_group_id is null)
    or (ownership_type = 'group' and owner_id is null and home_group_id is not null and (select private.is_group_member(home_group_id)))
  )
);
create policy "Owners or home group managers can update resources" on public.vault_learning_resources
for update to authenticated using (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (select private.is_group_manager(home_group_id)))
) with check (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (select private.is_group_manager(home_group_id)))
);
create policy "Owners or home group managers can delete resources" on public.vault_learning_resources
for delete to authenticated using (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (select private.is_group_manager(home_group_id)))
);

create policy "Sharers and destination group members can view resource shares" on public.vault_resource_group_shares
for select to authenticated using (shared_by = (select auth.uid()) or (select private.is_group_member(group_id)));
create policy "Resource owners or home group managers can share to member groups" on public.vault_resource_group_shares
for insert to authenticated with check (
  shared_by = (select auth.uid()) and (select private.is_group_member(group_id))
  and exists (select 1 from public.vault_learning_resources r where r.id = resource_id and r.home_group_id is distinct from group_id and (
    (r.ownership_type = 'personal' and r.owner_id = (select auth.uid()))
    or (r.ownership_type = 'group' and (select private.is_group_manager(r.home_group_id)))
  ))
);
create policy "Sharers or destination group managers can revoke shares" on public.vault_resource_group_shares
for delete to authenticated using (shared_by = (select auth.uid()) or (select private.is_group_manager(group_id)));

create policy "Users can view their saved resources" on public.vault_saved_resources
for select to authenticated using (user_id = (select auth.uid()));
create policy "Users can save accessible resources" on public.vault_saved_resources
for insert to authenticated with check (
  user_id = (select auth.uid()) and resource_id is not null
  and exists (select 1 from public.vault_learning_resources r where r.id = resource_id)
);
create policy "Users can remove their saved resources" on public.vault_saved_resources
for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.vault_learning_resources to authenticated;
grant select, insert, delete on public.vault_resource_group_shares to authenticated;
grant select, insert, delete on public.vault_saved_resources to authenticated;
