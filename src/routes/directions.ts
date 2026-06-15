import { Router, Request, Response } from "express";
import db from "../db";
import { success, fail } from "../utils";

const router = Router();

router.get("/", (_req: Request, res: Response) => {
  const rows = db
    .prepare("SELECT * FROM ability_directions ORDER BY id ASC")
    .all();
  success(res, rows);
});

router.get("/:id", (req: Request, res: Response) => {
  const row = db
    .prepare("SELECT * FROM ability_directions WHERE id = ?")
    .get(req.params.id);
  if (!row) return fail(res, "能力方向不存在", 404, 404);
  success(res, row);
});

router.post("/", (req: Request, res: Response) => {
  const { name, description } = req.body;
  if (!name) return fail(res, "名称不能为空");
  try {
    const info = db
      .prepare(
        "INSERT INTO ability_directions (name, description) VALUES (?, ?)",
      )
      .run(name, description || "");
    const row = db
      .prepare("SELECT * FROM ability_directions WHERE id = ?")
      .get(info.lastInsertRowid);
    success(res, row, "创建成功");
  } catch (e: any) {
    fail(res, e.message || "创建失败");
  }
});

router.put("/:id", (req: Request, res: Response) => {
  const { name, description } = req.body;
  const existing = db
    .prepare("SELECT * FROM ability_directions WHERE id = ?")
    .get(req.params.id);
  if (!existing) return fail(res, "能力方向不存在", 404, 404);
  db.prepare(
    "UPDATE ability_directions SET name = ?, description = ? WHERE id = ?",
  ).run(
    name ?? (existing as any).name,
    description ?? (existing as any).description,
    req.params.id,
  );
  const row = db
    .prepare("SELECT * FROM ability_directions WHERE id = ?")
    .get(req.params.id);
  success(res, row, "更新成功");
});

router.delete("/:id", (req: Request, res: Response) => {
  const count = db
    .prepare("SELECT COUNT(*) as cnt FROM courses WHERE direction_id = ?")
    .get(req.params.id) as any;
  if (count.cnt > 0) return fail(res, "该方向下还有课程，无法删除");
  const info = db
    .prepare("DELETE FROM ability_directions WHERE id = ?")
    .run(req.params.id);
  if (info.changes === 0) return fail(res, "能力方向不存在", 404, 404);
  success(res, null, "删除成功");
});

export default router;
