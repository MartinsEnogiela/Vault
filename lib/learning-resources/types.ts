export type ResourceType = 'flashcard_deck' | 'question' | 'question_set';
export type ResourceOwnership = 'personal' | 'group';
export type ResourceSource =
  | 'manual' | 'anki' | 'csv' | 'tsv' | 'ai_paste' | 'ocr'
  | 'assessment_import' | 'imported';

export interface LearningResource {
  id: string;
  created_by: string;
  ownership_type: ResourceOwnership;
  owner_id: string | null;
  home_group_id: string | null;
  resource_type: ResourceType;
  title: string;
  description: string;
  learning_stage: 'Preclinicals' | 'Clinicals' | null;
  source_type: ResourceSource;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface SavedResource {
  id: string;
  user_id: string;
  resource_id: string | null;
  saved_title: string;
  saved_resource_type: ResourceType;
  saved_at: string;
}

export interface FlashcardInput {
  front: string;
  back: string;
  explanation?: string | null;
  position?: number;
  metadata?: Record<string, unknown>;
}

export interface Flashcard extends FlashcardInput {
  id: string;
  resource_id: string;
  created_at: string;
  updated_at: string;
}

export type FlashcardReviewState = 'new' | 'learning' | 'review' | 'relearning';

export interface FlashcardReviewProgress {
  id: string;
  user_id: string;
  card_id: string;
  review_state: FlashcardReviewState;
  due_at: string;
  interval_days: number;
  ease_factor: number;
  repetitions: number;
  lapses: number;
  last_reviewed_at: string | null;
  updated_at: string;
}
