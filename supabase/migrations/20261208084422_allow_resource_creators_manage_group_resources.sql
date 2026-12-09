drop policy if exists "Owners or home group managers can update resources" on public.vault_learning_resources;
create policy "Creators or home group managers can update resources" on public.vault_learning_resources
for update to authenticated using (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (
    created_by = (select auth.uid()) or (select private.is_group_manager(home_group_id))
  ))
) with check (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (
    created_by = (select auth.uid()) or (select private.is_group_manager(home_group_id))
  ))
);

drop policy if exists "Owners or home group managers can delete resources" on public.vault_learning_resources;
create policy "Creators or home group managers can delete resources" on public.vault_learning_resources
for delete to authenticated using (
  (ownership_type = 'personal' and owner_id = (select auth.uid()))
  or (ownership_type = 'group' and (
    created_by = (select auth.uid()) or (select private.is_group_manager(home_group_id))
  ))
);
