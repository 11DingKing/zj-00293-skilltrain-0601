export const __typeMarker = "skilltrain-types";

export type DeliveryMode = "online" | "offline";

export type BatchStatus =
  | "preparing"
  | "enrolling"
  | "full"
  | "in_progress"
  | "completed";

export type GraduationDestination = "further_study" | "employment" | "pending";

export interface AbilityDirection {
  id: number;
  name: string;
  description: string;
  created_at: string;
}

export interface Course {
  id: number;
  name: string;
  direction_id: number;
  target_grades: string;
  delivery_mode: DeliveryMode;
  enrollment_limit: number | null;
  description: string;
  created_at: string;
}

export interface CourseBatch {
  id: number;
  course_id: number;
  batch_name: string;
  start_date: string;
  end_date: string;
  instructor: string;
  enrollment_limit: number;
  actual_attendance: number | null;
  status: BatchStatus;
  created_at: string;
}

export interface Enrollment {
  id: number;
  batch_id: number;
  student_name: string;
  student_id: string;
  enrolled_at: string;
  status: "enrolled" | "dropped";
}

export interface CompletionRecord {
  id: number;
  enrollment_id: number;
  completed_at: string | null;
  has_certificate: boolean;
  graduation_destination: GraduationDestination | null;
}

export interface CourseReview {
  id: number;
  enrollment_id: number;
  batch_id: number;
  course_id: number;
  student_id: string;
  student_name: string;
  teaching_quality: number;
  content_practicality: number;
  gain_level: number;
  overall_score: number;
  comment: string;
  created_at: string;
}

export interface ReviewStats {
  review_count: number;
  avg_teaching_quality: number | null;
  avg_content_practicality: number | null;
  avg_gain_level: number | null;
  avg_overall_score: number | null;
}

export interface CourseReputation {
  review_count: number;
  avg_overall_score: number | null;
  avg_teaching_quality: number | null;
  avg_content_practicality: number | null;
  avg_gain_level: number | null;
  low_score_flag: boolean;
  consecutive_low_batches: number;
  suggest_suspend: boolean;
}
