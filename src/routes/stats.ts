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
      COUNT(DISTINCT CASE WHEN cr.has_certificate = 1 THEN e.id END) as certified_students
    FROM ability_directions d
    LEFT JOIN courses c ON c.direction_id = d.id
    LEFT JOIN course_batches b ON b.course_id = c.id
    LEFT JOIN enrollments e ON e.batch_id = b.id AND e.status = 'enrolled'
    LEFT JOIN completion_records cr ON cr.enrollment_id = e.id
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
      b.actual_attendance,
      b.status,
      COUNT(e.id) as enrolled_count
    FROM course_batches b
    JOIN courses c ON c.id = b.course_id
    JOIN ability_directions d ON d.id = c.direction_id
    LEFT JOIN enrollments e ON e.batch_id = b.id AND e.status = 'enrolled'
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
      actual_attendance: r.actual_attendance,
      status: r.status,
      enrolled_count: r.enrolled_count,
      attendance_rate:
        r.enrollment_limit > 0
          ? +(r.enrolled_count / r.enrollment_limit).toFixed(4)
          : 0,
      actual_attendance_rate:
        r.enrollment_limit > 0 && r.actual_attendance !== null
          ? +(r.actual_attendance / r.enrollment_limit).toFixed(4)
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

  success(res, {
    direction_count: directions.cnt,
    course_count: courses.cnt,
    batch_count: batches.cnt,
    total_enrolled_students: students.cnt,
    total_completed_students: completed.cnt,
    total_certified_students: certified.cnt,
    overall_completion_rate:
      students.cnt > 0 ? +(completed.cnt / students.cnt).toFixed(4) : 0,
    overall_certification_rate:
      completed.cnt > 0 ? +(certified.cnt / completed.cnt).toFixed(4) : 0,
  });
});

export default router;
