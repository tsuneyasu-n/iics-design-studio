export interface HearingQuestion {
  id: string;
  category: string;
  question_key: string;
  question_text: string;
  question_type: string;
  options: string | null;
  is_required: number;
  display_order: number;
  help_text: string | null;
  answer: string | null;
}

export interface HearingForm {
  id: string;
  interface_id: string;
  status: string;
  share_token: string | null;
  questions: HearingQuestion[];
  created_at: string;
}
