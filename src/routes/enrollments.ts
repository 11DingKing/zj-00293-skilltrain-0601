import { Router, Request, Response } from "express";
import db from "../db";
import { success, fail } from "../utils";
import { autoUpdateFullStatus, getEffectiveLimit } from "./batches";

const router = Router();

router.get("/", (req: Request, res: Response) => {
  const { batch_id, student_id } = req.query;
  let sql = "SELECT * FROM enrollments WHERE 1=1";
  const params: any[] = [];
  if (batch_id) {
    sql += " AND batch_id = ?";
    params.push(batch_id);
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
    .prepare("SELECT * FROM enrollments WHERE id = ?")
    .get(req.params.id);
  if (!row) return fail(res, "报名记录不存在", 404, 404);
  success(res, row);
});

router.post("/", (req: Request, res: Response) => {
  const { batch_id, student_name, student_id } = req.body;
  if (!batch_id || !student_name || !student_id) {
    return fail(res, "缺少必要参数");
  }

  const batch = db
    .prepare("SELECT * FROM course_batches WHERE id = ?")
    .get(batch_id) as any;
  if (!batch) return fail(res, "批次不存在");
  if (batch.status !== "enrolling") {
    return fail(res, `当前批次状态为 ${batch.status}，无法报名`);
  }

  const existing = db
    .prepare("SELECT id FROM enrollments WHERE batch_id = ? AND student_id = ?")
    .get(batch_id, student_id);
  if (existing) return fail(res, "该学生已在此批次报名");

  const effectiveLimit = getEffectiveLimit(batch_id);

  const countRow = db
    .prepare(
      "SELECT COUNT(*) as cnt FROM enrollments WHERE batch_id = ? AND status = 'enrolled'",
    )
    .get(batch_id) as any;

  if (countRow.cnt >= effectiveLimit) {
    return fail(res, "该批次已报满");
  }

  const info = db
    .prepare(
      "INSERT INTO enrollments (batch_id, student_name, student_id) VALUES (?, ?, ?)",
    )
    .run(batch_id, student_name, student_id);

  autoUpdateFullStatus(Number(batch_id));

  const row = db
    .prepare("SELECT * FROM enrollments WHERE id = ?")
    .get(info.lastInsertRowid);
  success(res, row, "报名成功");
});

router.delete("/:id", (req: Request, res: Response) => {
  const enrollment = db
    .prepare("SELECT * FROM enrollments WHERE id = ?")
    .get(req.params.id) as any;
  if (!enrollment) return fail(res, "报名记录不存在", 404, 404);

  db.prepare("UPDATE enrollments SET status = 'dropped' WHERE id = ?").run(
    req.params.id,
  );
  autoUpdateFullStatus(Number(enrollment.batch_id));
  const row = db
    .prepare("SELECT * FROM enrollments WHERE id = ?")
    .get(req.params.id);
  success(res, row, "已退课");
});

export default router;
