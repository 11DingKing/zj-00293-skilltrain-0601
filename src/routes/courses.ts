import { Router, Request, Response } from "express";
import db from "../db";
import { success, fail, parseGrades } from "../utils";
import { getCourseReputation } from "./reviews";
import { autoUpdateAllBatchesOfCourse } from "./batches";

const router = Router();

function formatCourse(row: any) {
  const reputation = getCourseReputation(row.id);
  return {
    ...row,
    target_grades: parseGrades(row.target_grades),
    reputation,
  };
}

router.get("/", (req: Request, res: Response) => {
  const { direction_id, delivery_mode } = req.query;
  let sql = "SELECT * FROM courses WHERE 1=1";
  const params: any[] = [];
  if (direction_id) {
    sql += " AND direction_id = ?";
    params.push(direction_id);
  }
  if (delivery_mode) {
    sql += " AND delivery_mode = ?";
    params.push(delivery_mode);
  }
  sql += " ORDER BY id DESC";
  const rows = db
    .prepare(sql)
    .all(...params)
    .map(formatCourse);
  success(res, rows);
});

router.get("/:id", (req: Request, res: Response) => {
  const row = db
    .prepare("SELECT * FROM courses WHERE id = ?")
    .get(req.params.id);
  if (!row) return fail(res, "课程不存在", 404, 404);
  success(res, formatCourse(row));
});

router.post("/", (req: Request, res: Response) => {
  const {
    name,
    direction_id,
    target_grades,
    delivery_mode,
    enrollment_limit,
    description,
  } = req.body;
  if (!name || !direction_id || !target_grades || !delivery_mode) {
    return fail(res, "缺少必要参数");
  }
  if (!Array.isArray(target_grades)) {
    return fail(res, "target_grades 必须是数组");
  }
  if (
    enrollment_limit !== undefined &&
    enrollment_limit !== null &&
    (!Number.isInteger(enrollment_limit) || enrollment_limit < 1)
  ) {
    return fail(res, "enrollment_limit 必须是正整数或 null");
  }
  const direction = db
    .prepare("SELECT id FROM ability_directions WHERE id = ?")
    .get(direction_id);
  if (!direction) return fail(res, "所属能力方向不存在");

  const gradesStr = JSON.stringify(target_grades);
  const info = db
    .prepare(
      "INSERT INTO courses (name, direction_id, target_grades, delivery_mode, enrollment_limit, description) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .run(
      name,
      direction_id,
      gradesStr,
      delivery_mode,
      enrollment_limit ?? null,
      description || "",
    );
  const row = db
    .prepare("SELECT * FROM courses WHERE id = ?")
    .get(info.lastInsertRowid);
  success(res, formatCourse(row), "创建成功");
});

router.put("/:id", (req: Request, res: Response) => {
  const existing = db
    .prepare("SELECT * FROM courses WHERE id = ?")
    .get(req.params.id) as any;
  if (!existing) return fail(res, "课程不存在", 404, 404);

  const {
    name,
    direction_id,
    target_grades,
    delivery_mode,
    enrollment_limit,
    description,
  } = req.body;

  if (direction_id) {
    const direction = db
      .prepare("SELECT id FROM ability_directions WHERE id = ?")
      .get(direction_id);
    if (!direction) return fail(res, "所属能力方向不存在");
  }
  if (target_grades && !Array.isArray(target_grades)) {
    return fail(res, "target_grades 必须是数组");
  }
  if (
    enrollment_limit !== undefined &&
    enrollment_limit !== null &&
    (!Number.isInteger(enrollment_limit) || enrollment_limit < 1)
  ) {
    return fail(res, "enrollment_limit 必须是正整数或 null");
  }

  const gradesStr = target_grades
    ? JSON.stringify(target_grades)
    : existing.target_grades;

  const resolvedLimit =
    enrollment_limit !== undefined
      ? enrollment_limit
      : existing.enrollment_limit;

  db.prepare(
    "UPDATE courses SET name = ?, direction_id = ?, target_grades = ?, delivery_mode = ?, enrollment_limit = ?, description = ? WHERE id = ?",
  ).run(
    name ?? existing.name,
    direction_id ?? existing.direction_id,
    gradesStr,
    delivery_mode ?? existing.delivery_mode,
    resolvedLimit,
    description ?? existing.description,
    req.params.id,
  );

  autoUpdateAllBatchesOfCourse(Number(req.params.id));

  const row = db
    .prepare("SELECT * FROM courses WHERE id = ?")
    .get(req.params.id);
  success(res, formatCourse(row), "更新成功");
});

router.delete("/:id", (req: Request, res: Response) => {
  const count = db
    .prepare("SELECT COUNT(*) as cnt FROM course_batches WHERE course_id = ?")
    .get(req.params.id) as any;
  if (count.cnt > 0) return fail(res, "该课程下还有批次，无法删除");
  const info = db
    .prepare("DELETE FROM courses WHERE id = ?")
    .run(req.params.id);
  if (info.changes === 0) return fail(res, "课程不存在", 404, 404);
  success(res, null, "删除成功");
});

router.get("/:id/batches", (req: Request, res: Response) => {
  const rows = db
    .prepare(
      "SELECT * FROM course_batches WHERE course_id = ? ORDER BY id DESC",
    )
    .all(req.params.id);
  success(res, rows);
});

export default router;
