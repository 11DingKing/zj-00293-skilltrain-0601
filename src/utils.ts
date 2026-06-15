import { Response } from "express";

export function success(res: Response, data: unknown, message = "ok"): void {
  res.json({ code: 0, message, data });
}

export function fail(
  res: Response,
  message: string,
  code = 400,
  status = 400,
): void {
  res.status(status).json({ code, message, data: null });
}

export function parseGrades(gradesStr: string): string[] {
  try {
    const parsed = JSON.parse(gradesStr);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
