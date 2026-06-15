import express from "express";
import { initDb } from "./db";
import { seed } from "./seed";
import directionsRouter from "./routes/directions";
import coursesRouter from "./routes/courses";
import batchesRouter from "./routes/batches";
import enrollmentsRouter from "./routes/enrollments";
import completionsRouter from "./routes/completions";
import statsRouter from "./routes/stats";
import reviewsRouter from "./routes/reviews";

initDb();
seed();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get("/", (_req, res) => {
  res.json({
    name: "skilltrain-api",
    description: "微专业与职业能力培训课程管理系统",
    version: "1.0.0",
    endpoints: {
      directions: "/api/directions",
      courses: "/api/courses",
      batches: "/api/batches",
      enrollments: "/api/enrollments",
      completions: "/api/completions",
      reviews: "/api/reviews",
      stats: "/api/stats",
    },
  });
});

app.use("/api/directions", directionsRouter);
app.use("/api/courses", coursesRouter);
app.use("/api/batches", batchesRouter);
app.use("/api/enrollments", enrollmentsRouter);
app.use("/api/completions", completionsRouter);
app.use("/api/reviews", reviewsRouter);
app.use("/api/stats", statsRouter);

app.listen(PORT, () => {
  console.log(`🚀 培训课程管理系统 API 服务已启动`);
  console.log(`   地址: http://localhost:${PORT}`);
  console.log(`   数据库: data/skilltrain.db`);
});

export default app;
