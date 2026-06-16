import db, { initDb } from "./db";
import { calcOverallScore } from "./routes/reviews";

export function seed(): void {
  console.log("🌱 开始初始化示例数据...\n");

  const insertDir = db.prepare(
    "INSERT OR IGNORE INTO ability_directions (name, description) VALUES (?, ?)",
  );
  const dirs = [
    ["人工智能与大数据", "面向AI工程、数据分析、机器学习等岗位能力培养"],
    ["数字经济与跨境电商", "数字贸易、跨境运营、电商直播等方向"],
    ["智能制造与工业互联网", "工业机器人、智能产线、工业物联网等方向"],
    ["文创设计与数字媒体", "UI设计、视频剪辑、数字文创等方向"],
  ];
  const dirIds: number[] = [];
  dirs.forEach(([name, desc]) => {
    const info = insertDir.run(name, desc);
    if (info.changes > 0) {
      dirIds.push(Number(info.lastInsertRowid));
      console.log(`  ✓ 新增能力方向: ${name}`);
    } else {
      const row = db
        .prepare("SELECT id FROM ability_directions WHERE name = ?")
        .get(name) as any;
      dirIds.push(row.id);
      console.log(`  - 能力方向已存在: ${name}`);
    }
  });

  const insertCourse = db.prepare(
    "INSERT OR IGNORE INTO courses (name, direction_id, target_grades, delivery_mode, enrollment_limit, description) VALUES (?, ?, ?, ?, ?, ?)",
  );
  const courses = [
    [
      "Python数据分析实战",
      dirIds[0],
      JSON.stringify(["大二", "大三", "大四"]),
      "online",
      60,
      "从零掌握Python数据分析全流程",
    ],
    [
      "机器学习入门与应用",
      dirIds[0],
      JSON.stringify(["大三", "大四"]),
      "online",
      40,
      "监督学习、无监督学习及项目实战",
    ],
    [
      "跨境电商运营实务",
      dirIds[1],
      JSON.stringify(["大一", "大二", "大三"]),
      "offline",
      45,
      "亚马逊、速卖通平台运营实操",
    ],
    [
      "直播电商与短视频营销",
      dirIds[1],
      JSON.stringify(["大二", "大三"]),
      "online",
      80,
      "直播带货、短视频制作与投放",
    ],
    [
      "工业机器人编程与调试",
      dirIds[2],
      JSON.stringify(["大二", "大三", "大四"]),
      "offline",
      30,
      "ABB、FANUC机器人编程实训",
    ],
    [
      "UI/UX设计实战班",
      dirIds[3],
      JSON.stringify(["大一", "大二", "大三"]),
      "online",
      55,
      "用户界面设计与用户体验设计全流程",
    ],
  ];
  const courseIds: number[] = [];
  courses.forEach(([name, dirId, grades, mode, limit, desc]) => {
    const info = insertCourse.run(name, dirId, grades, mode, limit, desc);
    if (info.changes > 0) {
      courseIds.push(Number(info.lastInsertRowid));
      console.log(`  ✓ 新增课程: ${name}`);
    } else {
      const row = db
        .prepare("SELECT id FROM courses WHERE name = ?")
        .get(name) as any;
      courseIds.push(row.id);
      console.log(`  - 课程已存在: ${name}`);
    }
  });

  const insertBatch = db.prepare(
    `INSERT OR IGNORE INTO course_batches
     (course_id, batch_name, start_date, end_date, instructor, enrollment_limit, actual_attendance, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const batches = [
    [
      courseIds[0],
      "2026春季班",
      "2026-03-01",
      "2026-06-15",
      "张明",
      60,
      55,
      "in_progress",
    ],
    [
      courseIds[0],
      "2025秋季班",
      "2025-09-01",
      "2025-12-20",
      "李华",
      50,
      48,
      "completed",
    ],
    [
      courseIds[1],
      "2026春季班",
      "2026-03-10",
      "2026-07-05",
      "王强",
      40,
      null,
      "enrolling",
    ],
    [
      courseIds[2],
      "2026春季班",
      "2026-02-28",
      "2026-06-10",
      "陈晓",
      45,
      42,
      "in_progress",
    ],
    [
      courseIds[2],
      "2025暑期班",
      "2025-07-01",
      "2025-08-30",
      "刘洋",
      35,
      33,
      "completed",
    ],
    [
      courseIds[3],
      "2026春季班",
      "2026-03-05",
      "2026-05-30",
      "赵雪",
      80,
      null,
      "enrolling",
    ],
    [
      courseIds[4],
      "2026春季班",
      "2026-03-01",
      "2026-06-20",
      "孙磊",
      30,
      28,
      "in_progress",
    ],
    [
      courseIds[5],
      "2025秋季班",
      "2025-09-15",
      "2026-01-10",
      "周婷",
      55,
      52,
      "completed",
    ],
    [
      courseIds[5],
      "2026春季班",
      "2026-03-01",
      "2026-06-25",
      "周婷",
      60,
      null,
      "enrolling",
    ],
  ];
  const batchIds: number[] = [];
  batches.forEach(
    ([courseId, name, start, end, instructor, limit, attend, status]) => {
      const info = insertBatch.run(
        courseId,
        name,
        start,
        end,
        instructor,
        limit,
        attend,
        status,
      );
      if (info.changes > 0) {
        batchIds.push(Number(info.lastInsertRowid));
        console.log(
          `  ✓ 新增批次: ${name} (课程ID: ${courseId}, 状态: ${status})`,
        );
      } else {
        const row = db
          .prepare(
            "SELECT id FROM course_batches WHERE course_id = ? AND batch_name = ?",
          )
          .get(courseId, name) as any;
        batchIds.push(row.id);
        console.log(`  - 批次已存在: ${name}`);
      }
    },
  );

  const insertEnrollment = db.prepare(
    "INSERT OR IGNORE INTO enrollments (batch_id, student_name, student_id, status) VALUES (?, ?, ?, 'enrolled')",
  );
  const insertCompletion = db.prepare(
    "INSERT OR IGNORE INTO completion_records (enrollment_id, completed_at, has_certificate, graduation_destination) VALUES (?, ?, ?, ?)",
  );

  const firstNames = [
    "张",
    "李",
    "王",
    "刘",
    "陈",
    "杨",
    "黄",
    "赵",
    "周",
    "吴",
  ];
  const lastNames = [
    "明",
    "华",
    "强",
    "芳",
    "伟",
    "娜",
    "军",
    "敏",
    "磊",
    "静",
  ];

  const batchEnrollCounts: [number, number][] = [
    [batchIds[0], 55],
    [batchIds[1], 48],
    [batchIds[2], 28],
    [batchIds[3], 42],
    [batchIds[4], 33],
    [batchIds[5], 37],
    [batchIds[6], 28],
    [batchIds[7], 52],
    [batchIds[8], 41],
  ];

  let totalEnrollments = 0;
  batchEnrollCounts.forEach(([batchId, count], batchIdx) => {
    const batchStatus = (batches[batchIdx] as any)[7];
    for (let i = 0; i < count; i++) {
      const nameIdx = (batchIdx * 10 + i) % 100;
      const studentName =
        firstNames[nameIdx % 10] + lastNames[Math.floor(nameIdx / 10) % 10];
      const studentId = `S${String(batchId).padStart(3, "0")}${String(i + 1).padStart(4, "0")}`;

      const info = insertEnrollment.run(batchId, studentName, studentId);
      if (info.changes > 0) {
        totalEnrollments++;
        const enrollmentId = Number(info.lastInsertRowid);

        if (batchStatus === "completed") {
          const rand = Math.random();
          let hasCert = rand < 0.75;
          let dest: string | null = null;
          if (rand < 0.45) dest = "employment";
          else if (rand < 0.7) dest = "further_study";
          else dest = "pending";

          insertCompletion.run(
            enrollmentId,
            "2025-12-25",
            hasCert ? 1 : 0,
            dest,
          );
        } else if (
          batchStatus === "in_progress" &&
          i < Math.floor(count * 0.3)
        ) {
          insertCompletion.run(enrollmentId, null, 0, null);
        }
      }
    }
    const courseName =
      (
        courses.find(
          (c) => (c as any)[0] === (batches[batchIdx] as any)[0],
        ) as any
      )?.[0] || "";
    console.log(
      `  ✓ 批次 ${(batches[batchIdx] as any)[1]} (${courseName}): ${count} 名学生`,
    );
  });

  console.log(`\n🎉 初始化完成！`);
  console.log(`   能力方向: ${dirIds.length} 个`);
  console.log(`   课程: ${courseIds.length} 门`);
  console.log(`   批次: ${batchIds.length} 个`);
  console.log(`   新增报名: ${totalEnrollments} 条`);

  const insertReview = db.prepare(
    `INSERT OR IGNORE INTO course_reviews
     (enrollment_id, batch_id, course_id, student_id, student_name,
      teaching_quality, content_practicality, gain_level, overall_score, comment, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  const reviewComments = [
    "老师讲得很清楚，收获很大！",
    "内容很实用，能直接用到工作中。",
    "课程安排合理，节奏刚好。",
    "实践项目很有挑战性，学到很多。",
    "希望能有更多进阶内容。",
    "整体不错，推荐给同学。",
    "教学质量很高，答疑也很及时。",
    "内容偏基础，适合入门。",
    "收获满满，期待下期课程。",
    "老师经验丰富，案例很生动。",
  ];

  let totalReviews = 0;
  batchEnrollCounts.forEach(([batchId, count], batchIdx) => {
    const batchStatus = (batches[batchIdx] as any)[7];
    const courseId = (batches[batchIdx] as any)[0];
    if (batchStatus !== "completed") return;

    const enrollments = db
      .prepare(
        "SELECT * FROM enrollments WHERE batch_id = ? AND status = 'enrolled' ORDER BY id ASC",
      )
      .all(batchId) as any[];

    const reviewRate = 0.7 + Math.random() * 0.25;
    const baseScore = 3.5 + Math.random() * 1.2;

    enrollments.forEach((enrollment, idx) => {
      if (Math.random() > reviewRate) return;

      const scoreVariance = (Math.random() - 0.5) * 1.5;
      const tq = Math.max(
        1,
        Math.min(5, Math.round(baseScore + scoreVariance)),
      );
      const cp = Math.max(
        1,
        Math.min(5, Math.round(baseScore + (Math.random() - 0.5) * 1.2)),
      );
      const gl = Math.max(
        1,
        Math.min(5, Math.round(baseScore + (Math.random() - 0.5) * 1.3)),
      );

      const overall = calcOverallScore(tq, cp, gl);
      const comment =
        reviewComments[Math.floor(Math.random() * reviewComments.length)];
      const reviewDate = `2025-12-${20 + Math.floor(Math.random() * 10)}`;

      const info = insertReview.run(
        enrollment.id,
        batchId,
        courseId,
        enrollment.student_id,
        enrollment.student_name,
        tq,
        cp,
        gl,
        overall,
        comment,
        reviewDate,
      );
      if (info.changes > 0) totalReviews++;
    });

    const courseName =
      (
        courses.find(
          (c) => (c as any)[0] === (batches[batchIdx] as any)[0],
        ) as any
      )?.[0] || "";
    console.log(
      `  ✓ 批次 ${(batches[batchIdx] as any)[1]} (${courseName}): 生成 ${totalReviews} 条评价`,
    );
    totalReviews = 0;
  });

  console.log(`   评价: 已生成历史评价数据`);
}

if (require.main === module) {
  initDb();
  try {
    seed();
    process.exit(0);
  } catch (e) {
    console.error("❌ 初始化失败:", e);
    process.exit(1);
  }
}
