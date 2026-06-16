import { Router, Request, Response } from "express";
import db from "../db";
import { success } from "../utils";

const router = Router();

router.get("/directions", (_req: Request, res: Response) => {
  const rows = db
    .prepare(
      `
    SELECT
      d.id,
      d.name,
      d.description,
      COUNT(DISTINCT e.id) as total_students,
      COUNT(DISTINCT CASE WHEN cr.completed_at IS NOT NULL THEN e.id END) as completed_students,
      COUNT(DISTINCT CASE WHEN cr.has_certificate = 1 THEN e.id END) as certified_students,
      COUNT(DISTINCT rv.id) as review_count,
      AVG(rv.teaching_quality) as avg_teaching_quality,
      AVG(rv.content_practicality) as avg_content_practicality,
      AVG(rv.gain_level) as avg_gain_level,
      AVG(rv.overall_score) as avg_satisfaction_score
    FROM ability_directions d
    LEFT JOIN courses c ON c.direction_id = d.id
    LEFT JOIN course_batches b ON b.course_id = c.id
    LEFT JOIN enrollments e ON e.batch_id = b.id AND e.status = 'enrolled'
    LEFT JOIN completion_records cr ON cr.enrollment_id = e.id
    LEFT JOIN course_reviews rv ON rv.enrollment_id = e.id
    GROUP BY d.id
    ORDER BY d.id ASC
  `,
    )
    .all()
    .map((r: any) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      total_students: r.total_students,
      completed_students: r.completed_students,
      certified_students: r.certified_students,
      completion_rate:
        r.total_students > 0
          ? +(r.completed_students / r.total_students).toFixed(4)
          : 0,
      certification_rate:
        r.completed_students > 0
          ? +(r.certified_students / r.completed_students).toFixed(4)
          : 0,
      review_count: r.review_count,
      avg_teaching_quality: r.avg_teaching_quality
        ? +r.avg_teaching_quality.toFixed(2)
        : null,
      avg_content_practicality: r.avg_content_practicality
        ? +r.avg_content_practicality.toFixed(2)
        : null,
      avg_gain_level: r.avg_gain_level ? +r.avg_gain_level.toFixed(2) : null,
      avg_satisfaction_score: r.avg_satisfaction_score
        ? +r.avg_satisfaction_score.toFixed(2)
        : null,
    }));

  const total = {
    total_students: rows.reduce((s: number, r: any) => s + r.total_students, 0),
    completed_students: rows.reduce(
      (s: number, r: any) => s + r.completed_students,
      0,
    ),
    certified_students: rows.reduce(
      (s: number, r: any) => s + r.certified_students,
      0,
    ),
    review_count: rows.reduce((s: number, r: any) => s + r.review_count, 0),
  };

  success(res, { directions: rows, summary: total });
});

router.get("/batches", (req: Request, res: Response) => {
  const { course_id, direction_id } = req.query;

  let sql = `
    SELECT
      b.id,
      b.batch_name,
      b.course_id,
      c.name as course_name,
      c.direction_id,
      d.name as direction_name,
      b.start_date,
      b.end_date,
      b.instructor,
      b.enrollment_limit,
      c.enrollment_limit as course_enrollment_limit,
      MIN(b.enrollment_limit, COALESCE(c.enrollment_limit, b.enrollment_limit)) as effective_enrollment_limit,
      b.actual_attendance,
      b.status,
      COUNT(e.id) as enrolled_count,
      COUNT(rv.id) as review_count,
      AVG(rv.teaching_quality) as avg_teaching_quality,
      AVG(rv.content_practicality) as avg_content_practicality,
      AVG(rv.gain_level) as avg_gain_level,
      AVG(rv.overall_score) as avg_overall_score
    FROM course_batches b
    JOIN courses c ON c.id = b.course_id
    JOIN ability_directions d ON d.id = c.direction_id
    LEFT JOIN enrollments e ON e.batch_id = b.id AND e.status = 'enrolled'
    LEFT JOIN course_reviews rv ON rv.batch_id = b.id
    WHERE 1=1
  `;
  const params: any[] = [];
  if (course_id) {
    sql += " AND b.course_id = ?";
    params.push(course_id);
  }
  if (direction_id) {
    sql += " AND c.direction_id = ?";
    params.push(direction_id);
  }
  sql += " GROUP BY b.id ORDER BY b.id DESC";

  const rows = db
    .prepare(sql)
    .all(...params)
    .map((r: any) => ({
      id: r.id,
      batch_name: r.batch_name,
      course_id: r.course_id,
      course_name: r.course_name,
      direction_id: r.direction_id,
      direction_name: r.direction_name,
      start_date: r.start_date,
      end_date: r.end_date,
      instructor: r.instructor,
      enrollment_limit: r.enrollment_limit,
      course_enrollment_limit: r.course_enrollment_limit,
      effective_enrollment_limit: r.effective_enrollment_limit,
      actual_attendance: r.actual_attendance,
      status: r.status,
      enrolled_count: r.enrolled_count,
      attendance_rate:
        r.effective_enrollment_limit > 0
          ? +(r.enrolled_count / r.effective_enrollment_limit).toFixed(4)
          : 0,
      actual_attendance_rate:
        r.enrolled_count > 0 && r.actual_attendance !== null
          ? +(r.actual_attendance / r.enrolled_count).toFixed(4)
          : null,
      review_count: r.review_count,
      avg_teaching_quality: r.avg_teaching_quality
        ? +r.avg_teaching_quality.toFixed(2)
        : null,
      avg_content_practicality: r.avg_content_practicality
        ? +r.avg_content_practicality.toFixed(2)
        : null,
      avg_gain_level: r.avg_gain_level ? +r.avg_gain_level.toFixed(2) : null,
      avg_overall_score: r.avg_overall_score
        ? +r.avg_overall_score.toFixed(2)
        : null,
    }));

  success(res, rows);
});

router.get("/overview", (_req: Request, res: Response) => {
  const directions = db
    .prepare("SELECT COUNT(*) as cnt FROM ability_directions")
    .get() as any;
  const courses = db
    .prepare("SELECT COUNT(*) as cnt FROM courses")
    .get() as any;
  const batches = db
    .prepare("SELECT COUNT(*) as cnt FROM course_batches")
    .get() as any;
  const students = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM enrollments WHERE status = 'enrolled'",
    )
    .get() as any;
  const completed = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM completion_records WHERE completed_at IS NOT NULL",
    )
    .get() as any;
  const certified = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM completion_records WHERE has_certificate = 1",
    )
    .get() as any;
  const reviews = db
    .prepare("SELECT COUNT(*) as cnt FROM course_reviews")
    .get() as any;
  const avgSatisfaction = db
    .prepare("SELECT AVG(overall_score) as avg FROM course_reviews")
    .get() as any;

  success(res, {
    direction_count: directions.cnt,
    course_count: courses.cnt,
    batch_count: batches.cnt,
    total_enrolled_students: students.cnt,
    total_completed_students: completed.cnt,
    total_certified_students: certified.cnt,
    total_reviews: reviews.cnt,
    overall_completion_rate:
      students.cnt > 0 ? +(completed.cnt / students.cnt).toFixed(4) : 0,
    overall_certification_rate:
      completed.cnt > 0 ? +(certified.cnt / completed.cnt).toFixed(4) : 0,
    overall_satisfaction_score: avgSatisfaction.avg
      ? +avgSatisfaction.avg.toFixed(2)
      : null,
  });
});

export default router;
