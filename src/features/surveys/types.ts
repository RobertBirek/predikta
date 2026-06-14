export type QuestionType = 'text' | 'single_choice' | 'multiple_choice' | 'rating';

export type SurveyRow = {
  id: string;
  title: string;
  description: string;
  is_active: boolean;
  starts_at: string | null;
  ends_at: string | null;
  created_by: string | null;
  question_count: number;
  response_count: number;
  created_at: string;
  updated_at: string;
};

export type QuestionRow = {
  id: string;
  survey_id: string;
  question_text: string;
  question_type: QuestionType;
  options: string[];
  sort_order: number;
  required: boolean;
};

export type QuestionForm = {
  question_text: string;
  question_type: QuestionType;
  options: string[];
  required: boolean;
  sort_order: number;
};

export type SurveyForm = {
  title: string;
  description: string;
  is_active: boolean;
  starts_at: string;
  ends_at: string;
};

export type ResultsRow = {
  question_id: string;
  question_text: string;
  question_type: QuestionType;
  sort_order: number;
  total_answers: number;
  text_answers: string | null;
  choice_counts: Record<string, number> | null;
  rating_avg: number | null;
  rating_distribution: Record<string, number> | null;
};

export const QUESTION_TYPES: { value: QuestionType; label: string }[] = [
  { value: 'text', label: 'Tekstowe' },
  { value: 'single_choice', label: 'Wybór pojedynczy' },
  { value: 'multiple_choice', label: 'Wybór wielokrotny' },
  { value: 'rating', label: 'Ocena (1-5)' },
];

export const formatTime = (value: string | null) => (value ? new Date(value).toLocaleString('pl-PL') : '—');

export const emptySurveyForm: SurveyForm = {
  title: '',
  description: '',
  is_active: false,
  starts_at: '',
  ends_at: '',
};
