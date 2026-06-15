import { Router, Request, Response } from "express";
import db from "../db";
import { success, fail } from "../utils";

const router = Router();

router.get("/", (req: Request, res: Response) => {
  const { batch_id, has_certificate, graduation_destination } = req.query;
  let sql = `
    SELECT cr.*, e.student_name, e.student_id, e.batch_id, e.enrolled_at
    FROM completion_records cr
    JOIN enrollments e ON cr.enrollment_id = e.id
    WHERE 1=1
  `;
  const params: any[] = [];
  if (batch_id) {
    sql += " AND e.batch_id = ?";
    params.push(batch_id);
  }
  if (has_certificate !== undefined) {
    sql += " AND cr.has_certificate = ?";
    params.push(has_certificate ? 1 : 0);
  }
  if (graduation_destination) {
    sql += " AND cr.graduation_destination = ?";
    params.push(graduation_destination);
  }
  sql += " ORDER BY cr.id DESC";
  const rows = db
    .prepare(sql)
    .all(...params)
    .map((r: any) => ({
      ...r,
      has_certificate: !!r.has_certificate,
    }));
  success(res, rows);
});

router.get("/:id", (req: Request, res: Response) => {
  const row = db
    .prepare(
      `
    SELECT cr.*, e.student_name, e.student_id, e.batch_id
    FROM completion_records cr
    JOIN enrollments e ON cr.enrollment_id = e.id
    WHERE cr.id = ?
  `,
    )
    .get(req.params.id);
  if (!row) return fail(res, "完课记录不存在", 404, 404);
  success(res, {
    ...(row as any),
    has_certificate: !!(row as any).has_certificate,
  });
});

router.post("/", (req: Request, res: Response) => {
  const {
    enrollment_id,
    completed_at,
    has_certificate,
    graduation_destination,
  } = req.body;
  if (!enrollment_id) return fail(res, "缺少 enrollment_id");

  const enrollment = db
    .prepare("SELECT * FROM enrollments WHERE id = ?")
    .get(enrollment_id);
  if (!enrollment) return fail(res, "报名记录不存在");

  const existing = db
    .prepare("SELECT id FROM completion_records WHERE enrollment_id = ?")
    .get(enrollment_id);
  if (existing) return fail(res, "该报名已有完课记录，请使用更新接口");

  const info = db
    .prepare(
      `INSERT INTO completion_records (enrollment_id, completed_at, has_certificate, graduation_destination)
     VALUES (?, ?, ?, ?)`,
    )
    .run(
      enrollment_id,
      completed_at || null,
      has_certificate ? 1 : 0,
      graduation_destination || null,
    );
  const row = db
    .prepare("SELECT * FROM completion_records WHERE id = ?")
    .get(info.lastInsertRowid);
  success(
    res,
    { ...(row as any), has_certificate: !!(row as any).has_certificate },
    "创建成功",
  );
});

router.put("/:id", (req: Request, res: Response) => {
  const existing = db
    .prepare("SELECT * FROM completion_records WHERE id = ?")
    .get(req.params.id) as any;
  if (!existing) return fail(res, "完课记录不存在", 404, 404);

  const { completed_at, has_certificate, graduation_destination } = req.body;

  db.prepare(
    `UPDATE completion_records SET completed_at = ?, has_certificate = ?, graduation_destination = ? WHERE id = ?`,
  ).run(
    completed_at !== undefined ? completed_at : existing.completed_at,
    has_certificate !== undefined
      ? has_certificate
        ? 1
        : 0
      : existing.has_certificate,
    graduation_destination !== undefined
      ? graduation_destination
      : existing.graduation_destination,
    req.params.id,
  );
  const row = db
    .prepare("SELECT * FROM completion_records WHERE id = ?")
    .get(req.params.id);
  success(
    res,
    { ...(row as any), has_certificate: !!(row as any).has_certificate },
    "更新成功",
  );
});

export default router;
