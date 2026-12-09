alter table public.vault_flashcard_cards
  alter column front drop not null,
  alter column back drop not null;

comment on column public.vault_flashcard_cards.front is
  'Legacy content field; new flashcard content is stored in the resource storage provider.';

comment on column public.vault_flashcard_cards.back is
  'Legacy content field; new flashcard content is stored in the resource storage provider.';