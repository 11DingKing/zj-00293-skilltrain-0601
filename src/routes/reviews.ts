import { Router, Request, Response } from "express";
import db from "../db";
import { success, fail } from "../utils";

const router = Router();

export const LOW_SCORE_THRESHOLD = 3.0;
export const CONSECUTIVE_LOW_THRESHOLD = 3;

export function calcOverallScore(
  teachingQuality: number,
  contentPracticality: number,
  gainLevel: number,
): number {
  return +((teachingQuality + contentPracticality + gainLevel) / 3).toFixed(2);
}

export function getBatchReviewStats(batchId: number): any {
  const row = db
    .prepare(
      `
    SELECT
      COUNT(*) as review_count,
      AVG(teaching_quality) as avg_teaching_quality,
      AVG(content_practicality) as avg_content_practicality,
      AVG(gain_level) as avg_gain_level,
      AVG(overall_score) as avg_overall_score
    FROM course_reviews
    WHERE batch_id = ?
  `,
    )
    .get(batchId) as any;
  return {
    review_count: row.review_count,
    avg_teaching_quality: row.avg_teaching_quality
      ? +row.avg_teaching_quality.toFixed(2)
      : null,
    avg_content_practicality: row.avg_content_practicality
      ? +row.avg_content_practicality.toFixed(2)
      : null,
    avg_gain_level: row.avg_gain_level
      ? +row.avg_gain_level.toFixed(2)
      : null,
    avg_overall_score: row.avg_overall_score
      ? +row.avg_overall_score.toFixed(2)
      : null,
  };
}

export function getCourseReviewStats(courseId: number): any {
  const row = db
    .prepare(
      `
    SELECT
      COUNT(*) as review_count,
      AVG(teaching_quality) as avg_teaching_quality,
      AVG(content_practicality) as avg_content_practicality,
      AVG(gain_level) as avg_gain_level,
      AVG(overall_score) as avg_overall_score
    FROM course_reviews
    WHERE course_id = ?
  `,
    )
    .get(courseId) as any;
  return {
    review_count: row.review_count,
    avg_teaching_quality: row.avg_teaching_quality
      ? +row.avg_teaching_quality.toFixed(2)
      : null,
    avg_content_practicality: row.avg_content_practicality
      ? +row.avg_content_practicality.toFixed(2)
      : null,
    avg_gain_level: row.avg_gain_level
      ? +row.avg_gain_level.toFixed(2)
      : null,
    avg_overall_score: row.avg_overall_score
      ? +row.avg_overall_score.toFixed(2)
      : null,
  };
}

export function getCourseReputation(courseId: number): any {
  const stats = getCourseReviewStats(courseId);

  const completedBatches = db
    .prepare(
      `
    SELECT id, batch_name, end_date
    FROM course_batches
    WHERE course_id = ? AND status = 'completed'
    ORDER BY end_date DESC
  `,
    )
    .all(courseId) as any[];

  let consecutiveLow = 0;
  for (const batch of completedBatches) {
    const batchStats = getBatchReviewStats(batch.id);
    if (
      batchStats.review_count > 0 &&
      batchStats.avg_overall_score !== null &&
      batchStats.avg_overall_score < LOW_SCORE_THRESHOLD
    ) {
      consecutiveLow++;
    } else {
      break;
    }
  }

  const avgScore = stats.avg_overall_score;
  const lowScoreFlag =
    avgScore !== null && stats.review_count >= 5
      ? avgScore < LOW_SCORE_THRESHOLD
      : false;
  const suggestSuspend = consecutiveLow >= CONSECUTIVE_LOW_THRESHOLD;

  return {
    ...stats,
    low_score_flag: lowScoreFlag,
    consecutive_low_batches: consecutiveLow,
    suggest_suspend: suggestSuspend,
  };
}

router.get("/", (req: Request, res: Response) => {
  const { batch_id, course_id, student_id } = req.query;
  let sql = "SELECT * FROM course_reviews WHERE 1=1";
  const params: any[] = [];
  if (batch_id) {
    sql += " AND batch_id = ?";
    params.push(batch_id);
  }
  if (course_id) {
    sql += " AND course_id = ?";
    params.push(course_id);
  }
  if (student_id) {
    sql += " AND student_id = ?";
    params.push(student_id);
  }
  sql += " ORDER BY id DESC";
  const rows = db.prepare(sql).all(...params);
  success(res, rows);
});

router.get("/:id", (req: Request, res: Response) => {
  const row = db
    .prepare("SELECT * FROM course_reviews WHERE id = ?")
    .get(req.params.id);
  if (!row) return fail(res, "评价不存在", 404, 404);
  success(res, row);
});

router.post("/", (req: Request, res: Response) => {
  const {
    enrollment_id,
    teaching_quality,
    content_practicality,
    gain_level,
    comment,
  } = req.body;

  if (
    !enrollment_id ||
    teaching_quality === undefined ||
    content_practicality === undefined ||
    gain_level === undefined
  ) {
    return fail(res, "缺少必要参数");
  }

  const tq = Number(teaching_quality);
  const cp = Number(content_practicality);
  const gl = Number(gain_level);

  if (
    ![tq, cp, gl].every(
      (v) => Number.isInteger(v) && v >= 1 && v <= 5,
    )
  ) {
    return fail(res, "评分必须是 1-5 的整数");
  }

  const enrollment = db
    .prepare("SELECT * FROM enrollments WHERE id = ?")
    .get(enrollment_id) as any;
  if (!enrollment) return fail(res, "报名记录不存在");

  const completion = db
    .prepare(
      "SELECT * FROM completion_records WHERE enrollment_id = ? AND completed_at IS NOT NULL",
    )
    .get(enrollment_id);
  if (!completion) return fail(res, "学生尚未完成课程，无法评价");

  const batch = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(enrollment.batch_id) as any;
  if (!batch || batch.status !== "completed") {
    return fail(res, "对应批次尚未结课，无法评价");
  }

  const existing = db
    .prepare("SELECT id FROM course_reviews WHERE enrollment_id = ?")
    .get(enrollment_id);
  if (existing) return fail(res, "该学生已提交过评价");

  const course = db
    .prepare("SELECT course_id FROM course_batches WHERE id = ?")
    .get(enrollment.batch_id) as any;

  const overallScore = calcOverallScore(tq, cp, gl);

  const info = db
    .prepare(
      `INSERT INTO course_reviews
       (enrollment_id, batch_id, course_id, student_id, student_name,
        teaching_quality, content_practicality, gain_level, overall_score, comment)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      enrollment_id,
      enrollment.batch_id,
      course.course_id,
      enrollment.student_id,
      enrollment.student_name,
      tq,
      cp,
      gl,
      overallScore,
      comment || "",
    );

  const row = db
    .prepare("SELECT * FROM course_reviews WHERE id = ?")
    .get(info.lastInsertRowid);
  success(res, row, "评价提交成功");
});

router.get("/batch/:batchId/stats", (req: Request, res: Response) => {
  const stats = getBatchReviewStats(Number(req.params.batchId));
  success(res, stats);
});

router.get("/course/:courseId/stats", (req: Request, res: Response) => {
  const reputation = getCourseReputation(Number(req.params.courseId));
  success(res, reputation);
});

export default router;
