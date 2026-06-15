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
