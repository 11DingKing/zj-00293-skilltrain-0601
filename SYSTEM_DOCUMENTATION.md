# 职业能力培训台账系统 - 技术说明文档

## 一、系统整体架构

本系统是基于 **Express + TypeScript + SQLite** 构建的职业能力培训课程管理系统，采用分层架构设计：

```
┌─────────────────────────────────────────────────┐
│                  API 层 (Express)               │
│  routes/ 下各模块 RESTful 接口                   │
├─────────────────────────────────────────────────┤
│                  业务逻辑层                      │
│  状态流转、报名校验、统计计算、口碑预警           │
├─────────────────────────────────────────────────┤
│                  数据访问层                      │
│  db.ts 数据库初始化 + better-sqlite3             │
├─────────────────────────────────────────────────┤
│                  数据层                          │
│  data/skilltrain.db (SQLite)                    │
└─────────────────────────────────────────────────┘
```

核心实体关系：

```mermaid
erDiagram
    ability_directions ||--o{ courses : "包含"
    courses ||--o{ course_batches : "开设"
    course_batches ||--o{ enrollments : "接收报名"
    enrollments ||--o| completion_records : "产生完课记录"
    enrollments ||--o| course_reviews : "产生评价"

    ability_directions {
        INTEGER id PK
        TEXT name
        TEXT description
    }

    courses {
        INTEGER id PK
        TEXT name
        INTEGER direction_id FK
        TEXT target_grades
        TEXT delivery_mode
        INTEGER enrollment_limit
    }

    course_batches {
        INTEGER id PK
        INTEGER course_id FK
        TEXT batch_name
        TEXT start_date
        TEXT end_date
        TEXT instructor
        INTEGER enrollment_limit
        INTEGER actual_attendance
        TEXT status
    }

    enrollments {
        INTEGER id PK
        INTEGER batch_id FK
        TEXT student_name
        TEXT student_id
        TEXT status
    }

    completion_records {
        INTEGER id PK
        INTEGER enrollment_id FK
        TEXT completed_at
        INTEGER has_certificate
        TEXT graduation_destination
    }

    course_reviews {
        INTEGER id PK
        INTEGER enrollment_id FK
        INTEGER teaching_quality
        INTEGER content_practicality
        INTEGER gain_level
        REAL overall_score
    }
```

---

## 二、课程批次状态流转机制

### 2.1 状态定义

状态枚举定义在 [types.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/types.ts#L5-L10)：

```typescript
type BatchStatus =
  | "preparing"    // 筹备中
  | "enrolling"    // 报名中
  | "full"         // 已满员
  | "in_progress"  // 上课中
  | "completed";   // 已结课
```

### 2.2 状态流转图

```mermaid
stateDiagram-v2
    [*] --> preparing: 创建批次\nPOST /api/batches
    preparing --> enrolling: 手动流转\nPOST /transition
    enrolling --> full: 报名满额\n(自动触发)
    full --> enrolling: 有人退课\n(自动触发)
    enrolling --> in_progress: 手动流转\nPOST /transition
    full --> in_progress: 手动流转\nPOST /transition
    in_progress --> completed: 手动流转\n(需先登actual_attendance)
    completed --> [*]
```

### 2.3 流转规则代码实现

状态流转规则硬编码在 [batches.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L9-L15)：

```typescript
const STATUS_FLOW: Record<BatchStatus, BatchStatus[]> = {
  preparing: ["enrolling"],
  enrolling: ["full", "in_progress"],
  full: ["enrolling", "in_progress"],
  in_progress: ["completed"],
  completed: [],
};
```

### 2.4 流转接口实现

状态变更通过 [batches.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L183-L218) 的 `POST /api/batches/:id/transition` 接口处理：

| 关键校验点 | 代码位置 | 说明 |
|-----------|---------|------|
| 目标状态合法性 | [batches.ts#L192-L195](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L192-L195) | 检查是否在 STATUS_FLOW 允许列表中 |
| 结课前校验 | [batches.ts#L197-L199](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L197-L199) | 流转到 completed 前必须登记 actual_attendance |

### 2.5 自动状态变更（满额/不满额）

`autoUpdateFullStatus` 函数在 [batches.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L40-L56) 中实现，会在以下时机自动触发：

- 学生报名成功后：[enrollments.ts#L70](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/enrollments.ts#L70)
- 学生退课后：[enrollments.ts#L87](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/enrollments.ts#L87)
- 批次信息更新后：[batches.ts#L168](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L168)
- 课程名额更新后：[courses.ts#L145](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/courses.ts#L145)

---

## 三、报名占名额与满额停招逻辑

### 3.1 双重名额限制

名额计算采用 **课程级名额 + 批次级名额** 的双重限制，取较小值作为实际限制。

代码实现在 [batches.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L26-L38) 的 `getEffectiveLimit` 函数：

```typescript
function getEffectiveLimit(batchId: number): number {
  const batch = db.prepare("SELECT * FROM course_batches WHERE id = ?").get(batchId);
  const course = db.prepare("SELECT * FROM courses WHERE id = ?").get(batch.course_id);
  
  if (course && course.enrollment_limit !== null) {
    return Math.min(batch.enrollment_limit, course.enrollment_limit);
  }
  return batch.enrollment_limit;
}
```

数据库表字段：
- `courses.enrollment_limit`：课程级名额限制（可为 null，表示不限制）
- `course_batches.enrollment_limit`：批次级名额限制（默认 50）

### 3.2 报名校验流程

报名接口在 [enrollments.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/enrollments.ts#L33-L76) 的 `POST /api/enrollments`：

```mermaid
flowchart LR
    A[开始报名] --> B{批次状态是否为 enrolling?}
    B -->|否| Z[返回错误]
    B -->|是| C{学生是否已报名?}
    C -->|是| Z
    C -->|否| D[计算有效名额 getEffectiveLimit]
    D --> E{已报名人数 >= 有效名额?}
    E -->|是| Z[返回: 该批次已报满]
    E -->|否| F[插入 enrollments 表]
    F --> G[autoUpdateFullStatus 检查是否满额]
    G --> H[返回报名成功]
```

报名人数统计 SQL（仅统计状态为 `enrolled` 的学生）：
```sql
SELECT COUNT(*) as cnt FROM enrollments 
WHERE batch_id = ? AND status = 'enrolled'
```

### 3.3 退课机制

退课接口在 [enrollments.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/enrollments.ts#L78-L92)，采用软删除方式：
- 不删除记录，而是将 `enrollments.status` 更新为 `'dropped'`
- 退课后自动调用 `autoUpdateFullStatus`，如果原本是 `full` 状态且当前人数不足，自动变回 `enrolling`

---

## 四、分批次开班信息记录

### 4.1 批次数据表结构

批次信息存储在 `course_batches` 表，建表语句在 [db.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts#L38-L50)：

| 字段 | 类型 | 说明 | 代码位置 |
|-----|------|------|---------|
| `start_date` | TEXT | 开课日期（如 '2026-03-01'） | [db.ts#L42](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts#L42) |
| `end_date` | TEXT | 结课日期（如 '2026-06-15'） | [db.ts#L43](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts#L43) |
| `instructor` | TEXT | 授课教师姓名 | [db.ts#L44](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts#L44) |
| `enrollment_limit` | INTEGER | 批次招生名额 | [db.ts#L45](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts#L45) |
| `actual_attendance` | INTEGER | 实际报到人数（可 null） | [db.ts#L46](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts#L46) |

### 4.2 批次创建与编辑

- **创建批次**：[batches.ts#L104-L138](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L104-L138)
  - 必填字段：`course_id`, `batch_name`, `start_date`, `end_date`, `instructor`
  - 初始状态：`'preparing'`
  - 默认名额：50

- **编辑批次**：[batches.ts#L140-L181](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L140-L181)
  - 可更新字段：`batch_name`, `start_date`, `end_date`, `instructor`, `enrollment_limit`, `actual_attendance`
  - 更新后自动触发 `autoUpdateFullStatus`

### 4.3 实际报到人数的意义

`actual_attendance` 字段是 **结课的前置条件**，在 [batches.ts#L197-L199](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts#L197-L199) 校验：

```typescript
if (target_status === "completed" && batch.actual_attendance === null) {
  return fail(res, "结课前请先登记实际报到人数");
}
```

---

## 五、统计指标计算逻辑与数据来源

### 5.1 统计指标数据来源总图

```mermaid
flowchart TD
    subgraph 原始数据表
        T1[ability_directions\n能力方向表]
        T2[courses\n课程表]
        T3[course_batches\n批次表]
        T4[enrollments\n报名表]
        T5[completion_records\n完课记录表]
        T6[course_reviews\n评价表]
    end

    subgraph 按能力方向汇总
        S1[total_students\n累计惠及学生数]
        S2[completion_rate\n完课率]
        S3[certification_rate\n证书获取率]
    end

    subgraph 按批次汇总
        S4[attendance_rate\n报到率]
        S5[actual_attendance_rate\n实际到校率]
    end

    T1 -->|LEFT JOIN direction_id| T2
    T2 -->|LEFT JOIN course_id| T3
    T3 -->|LEFT JOIN batch_id + status='enrolled'| T4
    T4 -->|LEFT JOIN enrollment_id| T5
    T4 -->|LEFT JOIN enrollment_id| T6

    T4 -->|COUNT(DISTINCT e.id)| S1
    T4 -->|已完课人数 / 总报名人数| S2
    T5 -->|有证人数 / 已完课人数| S3
    T3 -->|报名人数 / 有效名额| S4
    T3 -->|actual_attendance / enrolled_count| S5
```

### 5.2 统计接口总览

所有统计逻辑集中在 [stats.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts)：

| 统计维度 | 接口路径 | 代码位置 |
|---------|---------|---------|
| 按能力方向汇总 | `GET /api/stats/directions` | [stats.ts#L7-L76](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L7-L76) |
| 按批次汇总 | `GET /api/stats/batches` | [stats.ts#L78-L162](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L78-L162) |
| 全局总览 | `GET /api/stats/overview` | [stats.ts#L164-L212](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L164-L212) |

### 5.3 按能力方向统计指标详解

SQL 主查询在 [stats.ts#L11-L30](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L11-L30)，采用 6 表 LEFT JOIN 关联：

```sql
FROM ability_directions d
LEFT JOIN courses c ON c.direction_id = d.id
LEFT JOIN course_batches b ON b.course_id = c.id
LEFT JOIN enrollments e ON e.batch_id = b.id AND e.status = 'enrolled'
LEFT JOIN completion_records cr ON cr.enrollment_id = e.id
LEFT JOIN course_reviews rv ON rv.enrollment_id = e.id
GROUP BY d.id
```

#### 5.3.1 累计惠及学生数 (total_students)

- **计算方式**：`COUNT(DISTINCT e.id)`
- **数据来源**：`enrollments` 表，仅统计 `status = 'enrolled'` 的记录
- **代码位置**：[stats.ts#L15](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L15)
- **注意**：用 `DISTINCT e.id` 而不是 `COUNT(DISTINCT e.student_id)`，意味着同一学生报多门课会被多次计数

#### 5.3.2 完课率 (completion_rate)

- **分子**：`COUNT(DISTINCT CASE WHEN cr.completed_at IS NOT NULL THEN e.id END)`
  - 数据来源：`completion_records.completed_at` 不为 null 的记录
  - 代码位置：[stats.ts#L16](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L16)
- **分母**：`total_students`（累计惠及学生数）
- **计算公式**：`completed_students / total_students`
- **代码位置**：[stats.ts#L41-L44](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L41-L44)

#### 5.3.3 证书获取率 (certification_rate)

- **分子**：`COUNT(DISTINCT CASE WHEN cr.has_certificate = 1 THEN e.id END)`
  - 数据来源：`completion_records.has_certificate = 1` 的记录
  - 代码位置：[stats.ts#L17](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L17)
- **分母**：`completed_students`（已完课学生数）
- **计算公式**：`certified_students / completed_students`
- **代码位置**：[stats.ts#L45-L48](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L45-L48)
- **注意**：分母是已完课学生，不是总报名学生

### 5.4 按批次统计指标详解

#### 5.4.1 报到率 (attendance_rate)

- **分子**：`enrolled_count` = `COUNT(e.id)`，来自 `enrollments` 表状态为 `enrolled` 的记录数
  - 代码位置：[stats.ts#L97](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L97)
- **分母**：`effective_enrollment_limit` = `MIN(b.enrollment_limit, COALESCE(c.enrollment_limit, b.enrollment_limit))`
  - 数据来源：`course_batches.enrollment_limit` 和 `courses.enrollment_limit` 取较小值
  - 代码位置：[stats.ts#L94](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L94)
- **计算公式**：`enrolled_count / effective_enrollment_limit`
- **代码位置**：[stats.ts#L140-L143](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L140-L143)

#### 5.4.2 实际到校率 (actual_attendance_rate)

- **分子**：`course_batches.actual_attendance`（人工登记的实际报到人数）
- **分母**：`enrolled_count`（报名人数）
- **计算公式**：`actual_attendance / enrolled_count`
- **代码位置**：[stats.ts#L144-L147](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts#L144-L147)
- **注意**：只有当 `actual_attendance !== null` 时才计算，否则返回 null

### 5.5 统计指标数据来源速查表

| 指标 | 表 & 字段 | 聚合方式 | 过滤条件 |
|-----|----------|---------|---------|
| **累计惠及学生数** | `enrollments.id` | COUNT(DISTINCT) | `status = 'enrolled'` |
| **完课学生数** | `enrollments.id` | COUNT(DISTINCT) | `completion_records.completed_at IS NOT NULL` |
| **获证学生数** | `enrollments.id` | COUNT(DISTINCT) | `completion_records.has_certificate = 1` |
| **完课率** | 完课学生数 / 累计惠及学生数 | DIVISION | - |
| **证书获取率** | 获证学生数 / 完课学生数 | DIVISION | - |
| **批次报名人数** | `enrollments.id` | COUNT | `status = 'enrolled'` |
| **批次报到率** | 报名人数 / 有效名额 | DIVISION | - |
| **批次实际到校率** | `course_batches.actual_attendance` / 报名人数 | DIVISION | `actual_attendance IS NOT NULL` |
| **有效名额** | `MIN(courses.enrollment_limit, course_batches.enrollment_limit)` | MIN | 课程级名额为 null 时取批次级 |

---

## 六、附：口碑预警机制（补充说明）

虽然不在用户问题范围内，但代码中包含口碑预警逻辑，一并说明：

代码在 [reviews.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/reviews.ts#L82-L123) 的 `getCourseReputation` 函数：

| 指标 | 阈值 | 说明 |
|-----|------|------|
| `low_score_flag` | 平均分 < 3.0 且评价数 >= 5 | 低分预警标志 |
| `consecutive_low_batches` | 连续 N 个已结课批次平均分 < 3.0 | 连续低分批次计数 |
| `suggest_suspend` | consecutive_low_batches >= 3 | 建议停课标志 |

评分计算：`(教学质量 + 内容实用性 + 收获程度) / 3`，代码在 [reviews.ts#L10-L16](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/reviews.ts#L10-L16)

---

## 七、代码文件速查索引

| 功能模块 | 核心文件 | 关键函数/常量 |
|---------|---------|--------------|
| 状态流转 | [batches.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts) | `STATUS_FLOW`, `autoUpdateFullStatus`, `transition` 接口 |
| 报名逻辑 | [enrollments.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/enrollments.ts) | `POST /` 报名, `DELETE /:id` 退课 |
| 名额计算 | [batches.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/batches.ts) | `getEffectiveLimit` |
| 统计聚合 | [stats.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/routes/stats.ts) | `/directions`, `/batches`, `/overview` |
| 类型定义 | [types.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/types.ts) | `BatchStatus`, 所有 interface |
| 数据库 | [db.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/db.ts) | `initDb`, 建表语句 |
| 示例数据 | [seed.ts](file:///Users/huangding/Documents/SOLOCODE%203/0614/mbp/zj-00293-skilltrain-5/src/seed.ts) | `seed` 函数 |
