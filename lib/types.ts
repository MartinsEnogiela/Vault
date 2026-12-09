export type Section = 'Home' | 'Learn' | 'Groups' | 'Schedule' | 'Profile' | 'Collections';

export type LearningStage = 'Preclinicals' | 'Clinicals';

export type AssessmentFormat =
  | 'MCQ' | 'Multiple response' | 'True/false' | 'Matching' | 'Fill in the gap'
  | 'Short answer' | 'Essay' | 'Case-based' | 'Short OSCE' | 'Long OSCE'
  | 'Steeplechase' | 'Image identification' | 'Practical checklist';

export type ActivityAccessMode = 'group_only' | 'share_link' | 'vault_discovery';
export type ActivityStatus = 'draft' | 'proposed' | 'approved' | 'published' | 'closed' | 'archived';
export type AssessmentMarkingMode = 'automatic' | 'manual' | 'rubric' | 'mixed';

export interface VaultGroup {
  id: string;
  name: string;
  description?: string;
  learningStage: LearningStage;
  courseIds: string[];
  createdBy: string;
  createdAt: string;
  status: 'active' | 'inactive';
}

export interface GroupMembership {
  groupId: string;
  userId: string;
  role: 'member' | 'manager';
  status: 'active' | 'left' | 'removed';
  joinedAt: string;
}

export interface AssessmentConfiguration {
  durationSeconds?: number;
  opensAt?: string;
  closesAt?: string;
  questionCount?: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  attemptsAllowed: number | 'unlimited';
  showFeedback: 'after_each' | 'after_submission' | 'after_close' | 'never';
  markingMode: AssessmentMarkingMode;
  resultsVisibility: 'private' | 'participant' | 'group_managers' | 'group';
  allowRetakes: boolean;
  allowLateEntry: boolean;
  offlinePolicy: 'practice_only' | 'online_required';
}

export interface GroupLearningActivity {
  id: string;
  groupId: string;
  title: string;
  description?: string;
  learningStage: LearningStage;
  courseId?: string;
  topicId?: string;
  formats: AssessmentFormat[];
  accessMode: ActivityAccessMode;
  status: ActivityStatus;
  scheduledAt?: string;
  shareToken?: string;
  shareExpiresAt?: string;
  configuration: AssessmentConfiguration;
  publishedSnapshotId?: string;
  createdBy: string;
  createdAt: string;
}

export interface AssessmentItemSnapshot {
  questionId: string;
  questionVersionId: string;
  position: number;
  points: number;
}

export interface PublishedAssessmentSnapshot {
  id: string;
  activityId: string;
  ruleVersion: number;
  items: AssessmentItemSnapshot[];
  configuration: AssessmentConfiguration;
  publishedAt: string;
}
