import { createClient } from '@/lib/supabase/client';
import type {
  Flashcard,
  FlashcardInput,
  FlashcardReviewProgress,
  FlashcardReviewState,
  LearningResource,
  ResourceOwnership,
  ResourceSource,
  ResourceType,
  SavedResource,
} from './types';

export * from './types';

export interface CreateResourceInput {
  ownership: ResourceOwnership;
  groupId?: string;
  type: ResourceType;
  title: string;
  description?: string;
  learningStage?: 'Preclinicals' | 'Clinicals';
  source?: ResourceSource;
  metadata?: Record<string, unknown>;
}

function requireText(value: string, field: string): string {
  const clean = value.trim();
  if (!clean) throw new Error(`${field} is required.`);
  return clean;
}

export async function createLearningResource(input: CreateResourceInput): Promise<LearningResource> {
  const title = requireText(input.title, 'Title');
  if (input.ownership === 'group' && !input.groupId) {
    throw new Error('Choose a group for a group-owned resource.');
  }
  if (input.ownership === 'personal' && input.groupId) {
    throw new Error('Personal resources cannot have a home group.');
  }

  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in to create a resource.');

  const row = {
    created_by: auth.user.id,
    ownership_type: input.ownership,
    owner_id: input.ownership === 'personal' ? auth.user.id : null,
    home_group_id: input.ownership === 'group' ? input.groupId : null,
    resource_type: input.type,
    title,
    description: input.description?.trim() ?? '',
    learning_stage: input.learningStage ?? null,
    source_type: input.source ?? 'manual',
    metadata: input.metadata ?? {},
  };

  const { data, error } = await supabase
    .from('vault_learning_resources')
    .insert(row)
    .select('*')
    .single();
  if (error) throw error;
  return data as LearningResource;
}

export async function listAccessibleResources(type?: ResourceType): Promise<LearningResource[]> {
  const supabase = createClient();
  let query = supabase.from('vault_learning_resources').select('*').order('updated_at', { ascending: false });
  if (type) query = query.eq('resource_type', type);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as LearningResource[];
}

export async function listMyResources(type?: ResourceType): Promise<LearningResource[]> {
  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in to view your resources.');

  let query = supabase
    .from('vault_learning_resources')
    .select('*')
    .eq('created_by', auth.user.id)
    .eq('ownership_type', 'personal')
    .order('updated_at', { ascending: false });

  if (type) query = query.eq('resource_type', type);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as LearningResource[];
}
export async function saveLearningResource(resourceId: string): Promise<SavedResource> {
  const supabase = createClient();
  const { data: resource, error: resourceError } = await supabase
    .from('vault_learning_resources')
    .select('id,title,resource_type')
    .eq('id', resourceId)
    .single();
  if (resourceError) throw resourceError;

  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in to save a resource.');

  const { data, error } = await supabase
    .from('vault_saved_resources')
    .insert({
      user_id: auth.user.id,
      resource_id: resource.id,
      saved_title: resource.title,
      saved_resource_type: resource.resource_type,
    })
    .select('*')
    .single();
  if (error?.code === '23505') {
    const { data: existing, error: existingError } = await supabase
      .from('vault_saved_resources').select('*').eq('user_id', auth.user.id)
      .eq('resource_id', resource.id).single();
    if (existingError) throw existingError;
    return existing as SavedResource;
  }
  if (error) throw error;
  return data as SavedResource;
}

export async function listSavedResources(): Promise<SavedResource[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('vault_saved_resources')
    .select('*')
    .order('saved_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SavedResource[];
}

export async function removeSavedResource(savedResourceId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('vault_saved_resources').delete().eq('id', savedResourceId);
  if (error) throw error;
}

export async function shareLearningResource(resourceId: string, groupId: string): Promise<void> {
  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in to share a resource.');
  const { error } = await supabase.from('vault_resource_group_shares').insert({
    resource_id: resourceId,
    group_id: groupId,
    shared_by: auth.user.id,
  });
  if (error?.code === '23505') return;
  if (error) throw error;
}

export async function revokeLearningResourceShare(resourceId: string, groupId: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('vault_resource_group_shares')
    .delete().eq('resource_id', resourceId).eq('group_id', groupId);
  if (error) throw error;
}

async function learningResourceRequest<T>(
  url: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  });

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message =
      typeof result.error === 'string'
        ? result.error
        : 'The learning resource request failed.';
    throw new Error(message);
  }

  return result as T;
}

export async function createFlashcardDeck(
  resource: Omit<CreateResourceInput, 'type'>,
  cards: FlashcardInput[],
): Promise<{ resource: LearningResource; cards: Flashcard[] }> {
  if (cards.length === 0) throw new Error('Add at least one flashcard.');

  const normalized = cards.map((card, index) => ({
    front: requireText(card.front, `Card ${index + 1} front`),
    back: requireText(card.back, `Card ${index + 1} back`),
    explanation: card.explanation?.trim() || null,
    position: card.position ?? index,
    metadata: card.metadata ?? {},
  }));

  return learningResourceRequest('/api/learning-resources', {
    method: 'POST',
    body: JSON.stringify({
      resource,
      cards: normalized,
    }),
  });
}

export async function getFlashcardDeck(resourceId: string): Promise<{
  resource: LearningResource;
  cards: Flashcard[];
}> {
  return learningResourceRequest(
    `/api/learning-resources?id=${encodeURIComponent(resourceId)}`
  );
}

export async function addFlashcard(
  resourceId: string,
  card: FlashcardInput
): Promise<Flashcard> {
  const normalized = {
    front: requireText(card.front, 'Front'),
    back: requireText(card.back, 'Back'),
    explanation: card.explanation?.trim() || null,
    ...(card.position !== undefined ? { position: card.position } : {}),
    metadata: card.metadata ?? {},
  };

  const result = await learningResourceRequest<{ card: Flashcard }>(
    `/api/learning-resources/${encodeURIComponent(resourceId)}/cards`,
    {
      method: 'POST',
      body: JSON.stringify({ card: normalized }),
    }
  );

  return result.card;
}

export async function updateFlashcard(
  cardId: string,
  changes: Partial<FlashcardInput>
): Promise<Flashcard> {
  const supabase = createClient();

  const { data: existing, error: lookupError } = await supabase
    .from('vault_flashcard_cards')
    .select('resource_id')
    .eq('id', cardId)
    .single();

  if (lookupError || !existing) {
    throw lookupError ?? new Error('Flashcard not found.');
  }

  const normalized: Partial<FlashcardInput> = { ...changes };

  if (changes.front !== undefined) {
    normalized.front = requireText(changes.front, 'Front');
  }
  if (changes.back !== undefined) {
    normalized.back = requireText(changes.back, 'Back');
  }
  if (changes.explanation !== undefined) {
    normalized.explanation = changes.explanation?.trim() || null;
  }

  const result = await learningResourceRequest<{ card: Flashcard }>(
    `/api/learning-resources/${encodeURIComponent(existing.resource_id)}/cards`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        cardId,
        changes: normalized,
      }),
    }
  );

  return result.card;
}

export async function deleteFlashcard(cardId: string): Promise<void> {
  const supabase = createClient();

  const { data: existing, error: lookupError } = await supabase
    .from('vault_flashcard_cards')
    .select('resource_id')
    .eq('id', cardId)
    .single();

  if (lookupError || !existing) {
    throw lookupError ?? new Error('Flashcard not found.');
  }

  await learningResourceRequest(
    `/api/learning-resources/${encodeURIComponent(existing.resource_id)}/cards`,
    {
      method: 'DELETE',
      body: JSON.stringify({ cardId }),
    }
  );
}
export async function saveFlashcardReview(
  cardId: string,
  review: {
    state: FlashcardReviewState;
    dueAt: string;
    intervalDays: number;
    easeFactor: number;
    repetitions: number;
    lapses: number;
    reviewedAt?: string | null;
  },
): Promise<FlashcardReviewProgress> {
  const supabase = createClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error('Sign in to save review progress.');
  const { data, error } = await supabase.from('vault_flashcard_review_progress').upsert({
    user_id: auth.user.id,
    card_id: cardId,
    review_state: review.state,
    due_at: review.dueAt,
    interval_days: review.intervalDays,
    ease_factor: review.easeFactor,
    repetitions: review.repetitions,
    lapses: review.lapses,
    last_reviewed_at: review.reviewedAt ?? new Date().toISOString(),
  }, { onConflict: 'user_id,card_id' }).select('*').single();
  if (error) throw error;
  return data as FlashcardReviewProgress;
}

export async function listMyFlashcardProgress(cardIds?: string[]): Promise<FlashcardReviewProgress[]> {
  const supabase = createClient();
  let query = supabase.from('vault_flashcard_review_progress').select('*');
  if (cardIds?.length) query = query.in('card_id', cardIds);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as FlashcardReviewProgress[];
}
