import { Router, Request, Response } from "express";
import db from "../db";
import { success, fail } from "../utils";
import type { BatchStatus } from "../types";
import { getBatchReviewStats } from "./reviews";

const router = Router();

const STATUS_FLOW: Record<BatchStatus, BatchStatus[]> = {
  preparing: ["enrolling"],
  enrolling: ["full", "in_progress"],
  full: ["enrolling", "in_progress"],
  in_progress: ["completed"],
  completed: [],
};

function getEnrolledCount(batchId: number): number {
  const row = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM enrollments WHERE batch_id = ? AND status = 'enrolled'",
    )
    .get(batchId) as any;
  return row.cnt;
}

function getEffectiveLimit(batchId: number): number {
  const batch = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(batchId) as any;
  if (!batch) return 0;
  const course = db
    .prepare("SELECT * FROM courses WHERE id = ?")
    .get(batch.course_id) as any;
  if (course && course.enrollment_limit !== null) {
    return Math.min(batch.enrollment_limit, course.enrollment_limit);
  }
  return batch.enrollment_limit;
}

function autoUpdateFullStatus(batchId: number): void {
  const batch = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(batchId) as any;
  if (!batch) return;
  const enrolled = getEnrolledCount(batchId);
  const effectiveLimit = getEffectiveLimit(batchId);
  if (batch.status === "enrolling" && enrolled >= effectiveLimit) {
    db.prepare("UPDATE course_batches SET status = 'full' WHERE id = ?").run(
      batchId,
    );
  } else if (batch.status === "full" && enrolled < effectiveLimit) {
    db.prepare(
      "UPDATE course_batches SET status = 'enrolling' WHERE id = ?",
    ).run(batchId);
  }
}

function autoUpdateAllBatchesOfCourse(courseId: number): void {
  const batches = db
    .prepare("SELECT id FROM course_batches WHERE course_id = ?")
    .all(courseId) as any[];
  for (const b of batches) {
    autoUpdateFullStatus(b.id);
  }
}

router.get("/", (req: Request, res: Response) => {
  const { course_id, status } = req.query;
  let sql = "SELECT * FROM course_batches WHERE 1=1";
  const params: any[] = [];
  if (course_id) {
    sql += " AND course_id = ?";
    params.push(course_id);
  }
  if (status) {
    sql += " AND status = ?";
    params.push(status);
  }
  sql += " ORDER BY id DESC";
  const rows = db
    .prepare(sql)
    .all(...params)
    .map((b: any) => ({
      ...b,
      enrolled_count: getEnrolledCount(b.id),
      review_stats: getBatchReviewStats(b.id),
    }));
  success(res, rows);
});

router.get("/:id", (req: Request, res: Response) => {
  const row = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(req.params.id);
  if (!row) return fail(res, "批次不存在", 404, 404);
  const result = {
    ...(row as any),
    enrolled_count: getEnrolledCount((row as any).id),
    review_stats: getBatchReviewStats((row as any).id),
  };
  success(res, result);
});

router.post("/", (req: Request, res: Response) => {
  const {
    course_id,
    batch_name,
    start_date,
    end_date,
    instructor,
    enrollment_limit,
  } = req.body;
  if (!course_id || !batch_name || !start_date || !end_date || !instructor) {
    return fail(res, "缺少必要参数");
  }
  const course = db
    .prepare("SELECT id FROM courses WHERE id = ?")
    .get(course_id);
  if (!course) return fail(res, "所属课程不存在");

  const info = db
    .prepare(
      `INSERT INTO course_batches (course_id, batch_name, start_date, end_date, instructor, enrollment_limit, status)
     VALUES (?, ?, ?, ?, ?, ?, 'preparing')`,
    )
    .run(
      course_id,
      batch_name,
      start_date,
      end_date,
      instructor,
      enrollment_limit || 50,
    );
  const row = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(info.lastInsertRowid);
  success(res, row, "创建成功");
});

router.put("/:id", (req: Request, res: Response) => {
  const existing = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(req.params.id) as any;
  if (!existing) return fail(res, "批次不存在", 404, 404);

  const {
    batch_name,
    start_date,
    end_date,
    instructor,
    enrollment_limit,
    actual_attendance,
  } = req.body;

  db.prepare(
    `UPDATE course_batches SET batch_name = ?, start_date = ?, end_date = ?, instructor = ?, enrollment_limit = ?, actual_attendance = ? WHERE id = ?`,
  ).run(
    batch_name ?? existing.batch_name,
    start_date ?? existing.start_date,
    end_date ?? existing.end_date,
    instructor ?? existing.instructor,
    enrollment_limit ?? existing.enrollment_limit,
    actual_attendance !== undefined
      ? actual_attendance
      : existing.actual_attendance,
    req.params.id,
  );
  autoUpdateFullStatus(Number(req.params.id));
  const row = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(req.params.id);
  success(
    res,
    {
      ...(row as any),
      enrolled_count: getEnrolledCount((row as any).id),
      review_stats: getBatchReviewStats((row as any).id),
    },
    "更新成功",
  );
});

router.post("/:id/transition", (req: Request, res: Response) => {
  const { target_status } = req.body;
  if (!target_status) return fail(res, "缺少 target_status 参数");

  const batch = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(req.params.id) as any;
  if (!batch) return fail(res, "批次不存在", 404, 404);

  const allowed = STATUS_FLOW[batch.status as BatchStatus] || [];
  if (!allowed.includes(target_status as BatchStatus)) {
    return fail(res, `无法从 ${batch.status} 流转到 ${target_status}`);
  }

  if (target_status === "completed" && batch.actual_attendance === null) {
    return fail(res, "结课前请先登记实际报到人数");
  }

  db.prepare("UPDATE course_batches SET status = ? WHERE id = ?").run(
    target_status,
    req.params.id,
  );
  autoUpdateFullStatus(Number(req.params.id));
  const row = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(req.params.id);
  success(
    res,
    {
      ...(row as any),
      enrolled_count: getEnrolledCount((row as any).id),
      review_stats: getBatchReviewStats((row as any).id),
    },
    "状态更新成功",
  );
});

router.delete("/:id", (req: Request, res: Response) => {
  const info = db
    .prepare("DELETE FROM course_batches WHERE id = ?")
    .run(req.params.id);
  if (info.changes === 0) return fail(res, "批次不存在", 404, 404);
  success(res, null, "删除成功");
});

export {
  router as default,
  getEnrolledCount,
  getEffectiveLimit,
  autoUpdateFullStatus,
  autoUpdateAllBatchesOfCourse,
};
