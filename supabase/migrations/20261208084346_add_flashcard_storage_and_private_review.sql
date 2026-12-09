create table public.vault_flashcard_cards (
  id uuid primary key default gen_random_uuid(),
  resource_id uuid not null references public.vault_learning_resources(id) on delete cascade,
  front text not null check (length(btrim(front)) > 0),
  back text not null check (length(btrim(back)) > 0),
  explanation text,
  position integer not null default 0 check (position >= 0),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index vault_flashcard_cards_resource_position_idx on public.vault_flashcard_cards(resource_id, position, created_at);

create table public.vault_flashcard_review_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id uuid not null references public.vault_flashcard_cards(id) on delete cascade,
  review_state text not null default 'new' check (review_state in ('new', 'learning', 'review', 'relearning')),
  due_at timestamptz not null default now(),
  interval_days numeric(10,2) not null default 0 check (interval_days >= 0),
  ease_factor numeric(5,3) not null default 2.5 check (ease_factor between 1.3 and 4.0),
  repetitions integer not null default 0 check (repetitions >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  last_reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint vault_flashcard_review_progress_user_card_unique unique (user_id, card_id)
);
create index vault_flashcard_review_progress_due_idx on public.vault_flashcard_review_progress(user_id, due_at);

create or replace function private.touch_vault_flashcard_card()
returns trigger language plpgsql security invoker set search_path = '' as $function$
begin
  if new.resource_id is distinct from old.resource_id then
    raise exception 'A flashcard cannot be moved to another resource';
  end if;
  new.updated_at := now();
  return new;
end;
$function$;
revoke all on function private.touch_vault_flashcard_card() from public, anon, authenticated;
create trigger vault_flashcard_cards_touch before update on public.vault_flashcard_cards
for each row execute function private.touch_vault_flashcard_card();

alter table public.vault_flashcard_cards enable row level security;
alter table public.vault_flashcard_review_progress enable row level security;

create policy "Users can view cards in accessible decks" on public.vault_flashcard_cards
for select to authenticated using (
  exists (select 1 from public.vault_learning_resources r where r.id = resource_id and r.resource_type = 'flashcard_deck')
);
create policy "Resource creators and home group managers manage deck cards" on public.vault_flashcard_cards
for insert to authenticated with check (
  exists (select 1 from public.vault_learning_resources r where r.id = resource_id and r.resource_type = 'flashcard_deck' and (
    (r.ownership_type = 'personal' and r.owner_id = (select auth.uid()))
    or (r.ownership_type = 'group' and (r.created_by = (select auth.uid()) or (select private.is_group_manager(r.home_group_id))))
  ))
);
create policy "Resource creators and home group managers update deck cards" on public.vault_flashcard_cards
for update to authenticated using (
  exists (select 1 from public.vault_learning_resources r where r.id = resource_id and r.resource_type = 'flashcard_deck' and (
    (r.ownership_type = 'personal' and r.owner_id = (select auth.uid()))
    or (r.ownership_type = 'group' and (r.created_by = (select auth.uid()) or (select private.is_group_manager(r.home_group_id))))
  ))
) with check (
  exists (select 1 from public.vault_learning_resources r where r.id = resource_id and r.resource_type = 'flashcard_deck' and (
    (r.ownership_type = 'personal' and r.owner_id = (select auth.uid()))
    or (r.ownership_type = 'group' and (r.created_by = (select auth.uid()) or (select private.is_group_manager(r.home_group_id))))
  ))
);
create policy "Resource creators and home group managers delete deck cards" on public.vault_flashcard_cards
for delete to authenticated using (
  exists (select 1 from public.vault_learning_resources r where r.id = resource_id and r.resource_type = 'flashcard_deck' and (
    (r.ownership_type = 'personal' and r.owner_id = (select auth.uid()))
    or (r.ownership_type = 'group' and (r.created_by = (select auth.uid()) or (select private.is_group_manager(r.home_group_id))))
  ))
);

create policy "Learners can view their own review progress" on public.vault_flashcard_review_progress
for select to authenticated using (user_id = (select auth.uid()));
create policy "Learners can create their own review progress" on public.vault_flashcard_review_progress
for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.vault_flashcard_cards c where c.id = card_id)
);
create policy "Learners can update their own review progress" on public.vault_flashcard_review_progress
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()) and exists (select 1 from public.vault_flashcard_cards c where c.id = card_id));
create policy "Learners can delete their own review progress" on public.vault_flashcard_review_progress
for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.vault_flashcard_cards to authenticated;
grant select, insert, update, delete on public.vault_flashcard_review_progress to authenticated;
