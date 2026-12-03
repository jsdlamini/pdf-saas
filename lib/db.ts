// Single shared PostgreSQL pool + one-time schema migration.
//
// Previously each route constructed `new Pool({ max: 1 })` per request, ran
// CREATE TABLE IF NOT EXISTS, and called pool.end() — a fresh TCP connection
// and a DDL round-trip on every request, with several error paths leaking the
// pool. One shared pool and a lazy, idempotent migration removes all of that.

import { Pool } from "pg";
import { execSync } from "node:child_process";

// NOTE: do not throw at import time. `next build` imports every route that
// imports this module, and the builder stage has no DATABASE_URL — a top-level
// throw breaks the build. Fail loudly in ensureMigrated() instead.

// Resolve the DB hostname to an IP once and connect by IP. Docker's embedded
// DNS can intermittently stall for long-lived Node processes, which surfaced
// as "timeout exceeded when trying to connect" and a 15s+ delay on every
// request. Connecting by IP removes that per-connection lookup entirely.
function resolveDbHost(url: string): string {
  if (!url) return url;
  try {
    const u = new URL(url);
    const host = u.hostname;
    if (host === "localhost" || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return url;
    const out = execSync(`getent hosts ${host}`, { encoding: "utf8", timeout: 3000 });
    const ip = out.trim().split(/\s+/)[0];
    if (ip) {
      u.hostname = ip;
      return u.toString();
    }
  } catch {
    // fall through to the original hostname
  }
  return url;
}

let connectionString = resolveDbHost(process.env.DATABASE_URL || "");

let pool = createDbPool();

function createDbPool(): Pool {
  // Re-resolve on every pool creation so a DB container IP change heals itself.
  connectionString = resolveDbHost(process.env.DATABASE_URL || "");
  const p = new Pool({
    connectionString: connectionString || "postgresql://localhost:5432/__missing__",
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 8_000,
    // TCP keepalive so long-lived idle connections are detected as dead.
    keepAlive: true,
  });
  // If the pool's connections die (e.g. a Docker network blip after a deploy),
  // replace it so the next query gets a fresh pool instead of an ever-failing
  // one. pg removes the broken client itself, but a recreated pool also clears
  // any stale socket/DNS state.
  p.on("error", (error) => {
    console.error("[db] pool error:", error instanceof Error ? error.message : String(error));
    pool = createDbPool();
  });
  return p;
}

// A thin query wrapper that retries transient connect timeouts (Docker DNS /
// network can be briefly unsettled right after a deploy), so one bad
// connection doesn't fail the request.
export const db = {
  async query(sql: string, params?: unknown[]) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await pool.query(sql, params);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (!msg.includes("timeout exceeded when trying to connect")) throw error;
        // Recreate the pool so a stale connection/DNS state (e.g. a DB
        // container IP change after a deploy) heals on the next attempt
        // instead of retrying the same dead pool.
        pool = createDbPool();
        if (attempt >= 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
      }
    }
  },
  connect() {
    return pool.connect();
  },
};

// Backfill assistant group-staff assignments: every user enrolled with
// role = 'assistant' in a course cohort is assigned to every practical group
// in that course, so pre-Phase-3 assistants (who predate the group_staff
// table) can still assess. Idempotent + duplicate-safe. Also run at seed time
// (see ensureGroupsSeeded) so fresh databases get the same backfill once the
// groups are created.
export const ASSISTANT_GROUP_STAFF_BACKFILL = `
  INSERT INTO wiserfiles_group_staff (group_id, user_id, role)
  SELECT g.id, e.user_id, 'assistant'
  FROM wiserfiles_enrollments e
  JOIN wiserfiles_cohorts c ON c.id = e.cohort_id
  JOIN wiserfiles_groups g ON g.course_id = c.course_id
  WHERE e.role = 'assistant' AND e.status = 'active'
  ON CONFLICT (group_id, user_id) DO NOTHING`;

export const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS wiserfiles_research_projects (
    user_id TEXT NOT NULL,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    entries JSONB NOT NULL,
    selected_path TEXT NOT NULL,
    last_compile_at TEXT NOT NULL DEFAULT 'Not compiled yet',
    revisions JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, id)
  )`,
  `CREATE INDEX IF NOT EXISTS wiserfiles_research_projects_user_updated_idx
   ON wiserfiles_research_projects (user_id, updated_at DESC)`,
  `ALTER TABLE wiserfiles_research_projects
   ADD COLUMN IF NOT EXISTS revisions JSONB NOT NULL DEFAULT '[]'::jsonb`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_collab_docs (
    project_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, file_path)
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_collab_presence (
    user_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#4ade80',
    cursor_pos INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, project_id)
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_shared_projects (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_user_secrets (
    user_id TEXT PRIMARY KEY,
    github_token TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE wiserfiles_user_secrets ADD COLUMN IF NOT EXISTS github_installation_id TEXT`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_analytics (
    id SERIAL PRIMARY KEY,
    event TEXT NOT NULL,
    path TEXT,
    referrer TEXT,
    tool TEXT,
    user_agent TEXT,
    ip_hash TEXT,
    country TEXT,
    city TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS country TEXT`,
  `ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS city TEXT`,
  `ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS user_id TEXT`,
  `ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS detail TEXT`,
  `ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS duration_ms INTEGER`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_feedback (
    id SERIAL PRIMARY KEY,
    user_id TEXT,
    email TEXT,
    kind TEXT NOT NULL DEFAULT 'general',
    rating INTEGER,
    reason TEXT,
    message TEXT,
    path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_user_roles (
    user_id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_ai_usage (
    user_key TEXT PRIMARY KEY,
    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    count INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_project_invites (
    id SERIAL PRIMARY KEY,
    project_id TEXT NOT NULL,
    project_name TEXT NOT NULL DEFAULT '',
    invited_by TEXT NOT NULL,
    shared_with_email TEXT NOT NULL,
    access_level TEXT NOT NULL DEFAULT 'read',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_seasons (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_cohorts (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    join_code TEXT UNIQUE NOT NULL,
    season_id INTEGER REFERENCES wiserfiles_seasons(id) ON DELETE SET NULL,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_challenges (
    id SERIAL PRIMARY KEY,
    slug TEXT UNIQUE NOT NULL,
    language TEXT NOT NULL,
    difficulty TEXT NOT NULL DEFAULT 'easy',
    statement_md TEXT NOT NULL,
    starter_code TEXT NOT NULL DEFAULT '',
    hidden_tests JSONB NOT NULL DEFAULT '[]'::jsonb,
    time_limit_ms INTEGER NOT NULL DEFAULT 15000,
    points INTEGER NOT NULL DEFAULT 10,
    season_id INTEGER REFERENCES wiserfiles_seasons(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS test_mode TEXT NOT NULL DEFAULT 'io'`,
  `ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS sample_input TEXT NOT NULL DEFAULT ''`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_submissions (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    cohort_id INTEGER REFERENCES wiserfiles_cohorts(id) ON DELETE SET NULL,
    season_id INTEGER REFERENCES wiserfiles_seasons(id) ON DELETE SET NULL,
    language TEXT NOT NULL,
    passed BOOLEAN NOT NULL DEFAULT FALSE,
    tests_passed INTEGER NOT NULL DEFAULT 0,
    tests_total INTEGER NOT NULL DEFAULT 0,
    exit_code INTEGER,
    output TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_challenge_solves (
    user_id TEXT NOT NULL,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    season_id INTEGER REFERENCES wiserfiles_seasons(id) ON DELETE SET NULL,
    points INTEGER NOT NULL DEFAULT 0,
    solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, challenge_id, cohort_id)
  )`,

  `CREATE TABLE IF NOT EXISTS wiserfiles_leaderboard_opt_in (
    user_id TEXT NOT NULL,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    opted_in BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (user_id, cohort_id)
  )`,

  // ── Courses + enrollment split ───────────────────────────────────
  // A course is a subject (persists across years); a cohort is course ×
  // season × section; enrollment is the membership record (role + status +
  // student_id). Leaderboard consent is a separate, shrinkable record.
  `CREATE TABLE IF NOT EXISTS wiserfiles_courses (
    id SERIAL PRIMARY KEY,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    institution TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (code, institution)
  )`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES wiserfiles_courses(id) ON DELETE SET NULL`,
  // Research projects may be tagged to the course they belong to (nullable for
  // existing projects). A course therefore reads like a project folder.
  `ALTER TABLE wiserfiles_research_projects ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES wiserfiles_courses(id) ON DELETE SET NULL`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS join_code_expires_at TIMESTAMPTZ`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS join_code_max_uses INTEGER`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS join_code_uses INTEGER NOT NULL DEFAULT 0`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_enrollments (
    user_id TEXT NOT NULL,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'student',
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    student_id TEXT,
    PRIMARY KEY (user_id, cohort_id)
  )`,

  // ── Roster (institutional student IDs) ──────────────────────────
  `CREATE TABLE IF NOT EXISTS wiserfiles_roster (
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    claimed_by TEXT,
    claimed_at TIMESTAMPTZ,
    PRIMARY KEY (cohort_id, student_id)
  )`,

  // ── Problem sets (assignments with due dates, owned by a course) ──
  `CREATE TABLE IF NOT EXISTS wiserfiles_problem_sets (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES wiserfiles_courses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    due_at TIMESTAMPTZ,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_problem_set_challenges (
    problem_set_id INTEGER NOT NULL REFERENCES wiserfiles_problem_sets(id) ON DELETE CASCADE,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (problem_set_id, challenge_id)
  )`,

  // ── Practice mode + integrity ─────────────────────────────────────
  `ALTER TABLE wiserfiles_submissions ADD COLUMN IF NOT EXISTS practice BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE wiserfiles_submissions ADD COLUMN IF NOT EXISTS source_hash TEXT`,

  // ── Contests ───────────────────────────────────────────────────
  // A cohort doubles as a contest: anyone can host one, with a time window,
  // scoring mode, prize tiers, an optional public page, and an assigned set of
  // challenges.
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS slug TEXT`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS scoring_mode TEXT NOT NULL DEFAULT 'solve'`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS prizes JSONB`,
  `CREATE UNIQUE INDEX IF NOT EXISTS wiserfiles_cohorts_slug_key ON wiserfiles_cohorts (slug) WHERE slug IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_contest_challenges (
    contest_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (contest_id, challenge_id)
  )`,

  // ── ICPC scoring + leaderboard freeze ───────────────────────────
  `ALTER TABLE wiserfiles_challenge_solves ADD COLUMN IF NOT EXISTS wrong_attempts INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE wiserfiles_challenge_solves ADD COLUMN IF NOT EXISTS penalty_minutes INTEGER`,
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS freeze_at TIMESTAMPTZ`,
  `ALTER TABLE wiserfiles_enrollments ADD COLUMN IF NOT EXISTS is_disqualified BOOLEAN NOT NULL DEFAULT FALSE`,

  // ── Hints that cost points ─────────────────────────────────────
  `ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS hints JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS hint_cost INTEGER NOT NULL DEFAULT 5`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_hint_reveals (
    user_id TEXT NOT NULL,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    hint_index INTEGER NOT NULL DEFAULT 0,
    cost INTEGER NOT NULL DEFAULT 0,
    revealed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, challenge_id, cohort_id, hint_index)
  )`,

  // ── Teams ──────────────────────────────────────────────────────
  `ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS team_mode BOOLEAN NOT NULL DEFAULT FALSE`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_teams (
    id SERIAL PRIMARY KEY,
    contest_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    captain_user_id TEXT NOT NULL,
    join_code TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (contest_id, name)
  )`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_team_members (
    team_id INTEGER NOT NULL REFERENCES wiserfiles_teams(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (team_id, user_id)
  )`,
  `ALTER TABLE wiserfiles_challenge_solves ADD COLUMN IF NOT EXISTS team_id INTEGER`,
  `ALTER TABLE wiserfiles_submissions ADD COLUMN IF NOT EXISTS team_id INTEGER`,

  // ── Practical groups (students add themselves) ─────────
  `CREATE TABLE IF NOT EXISTS wiserfiles_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    schedule TEXT NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 50,
    session_count INTEGER NOT NULL DEFAULT 4,
    test_count INTEGER NOT NULL DEFAULT 1,
    exam_count INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS session_count INTEGER NOT NULL DEFAULT 4`,
  `ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS test_count INTEGER NOT NULL DEFAULT 1`,
  `ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS exam_count INTEGER NOT NULL DEFAULT 1`,
  // Bump the default test count 1 → 3 for groups that already exist (new
  // groups are seeded with DEFAULT_TEST_COUNT = 3). The WHERE scope makes the
  // re-run a no-op and leaves teacher-customised counts untouched.
  `UPDATE wiserfiles_groups SET test_count = 3 WHERE test_count = 1`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_group_members (
    user_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    surname TEXT NOT NULL DEFAULT '',
    programme TEXT NOT NULL DEFAULT '',
    student_id TEXT NOT NULL DEFAULT '',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, group_id)
  )`,
  `ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS surname TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS programme TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS student_id TEXT NOT NULL DEFAULT ''`,

  // ── Practical-group assessment (assistant-marked sessions + tests) ────
  `CREATE TABLE IF NOT EXISTS wiserfiles_group_sessions (
    id SERIAL PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES wiserfiles_groups(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    max_marks INTEGER NOT NULL DEFAULT 10,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE wiserfiles_group_sessions ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'practical'`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_assessment_marks (
    session_id INTEGER NOT NULL REFERENCES wiserfiles_group_sessions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    score NUMERIC,
    PRIMARY KEY (session_id, student_id)
  )`,
  `CREATE TABLE IF NOT EXISTS wiserfiles_assessment_tests (
    group_id TEXT NOT NULL REFERENCES wiserfiles_groups(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    score NUMERIC,
    PRIMARY KEY (group_id, student_id)
  )`,

  // ── Practical-group switches (student moved between groups) ──
  `CREATE TABLE IF NOT EXISTS wiserfiles_group_switch_log (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    student_id TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    surname TEXT NOT NULL DEFAULT '',
    from_group_id TEXT NOT NULL,
    to_group_id TEXT NOT NULL,
    switched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS wiserfiles_group_switch_log_at_idx
   ON wiserfiles_group_switch_log (switched_at DESC)`,

  // ── Courses: revocable join links ──────────────────────────────
  // join_code becomes nullable so a course/contest can revoke its link while
  // keeping existing enrollments (and their submissions) intact.
  `ALTER TABLE wiserfiles_cohorts ALTER COLUMN join_code DROP NOT NULL`,

  // Default lecturer email domains for teacher gating (admin-settable later).
  `INSERT INTO wiserfiles_settings (key, value) VALUES ('lecturer_email_domains', 'uneswa.ac.sz')
   ON CONFLICT (key) DO NOTHING`,

  // ── CSC111 one-time seed ────────────────────────────────────────
  // Creates the course + its cohort (membership container) and enrols every
  // current practical-group member plus assistants. Idempotent and
  // duplicate-safe: re-runs on each deploy and inserts any missing members
  // without overwriting existing enrollments or inventing Clerk user ids.
  `INSERT INTO wiserfiles_courses (code, title, institution, owner_id)
   VALUES ('CSC111', 'Introduction to Computer Science', 'UNESWA', 'system')
   ON CONFLICT (code, institution) DO NOTHING`,

  `INSERT INTO wiserfiles_cohorts (name, join_code, slug, course_id, created_by)
   SELECT 'CSC111', NULL, 'csc111', c.id, 'system'
   FROM wiserfiles_courses c
   WHERE c.code = 'CSC111' AND c.institution = 'UNESWA'
     AND NOT EXISTS (SELECT 1 FROM wiserfiles_cohorts WHERE slug = 'csc111')`,

  // Map each group member's student number to their Clerk user id via the
  // existing enrollment roster first, else fall back to the group member's own
  // user id. Never invent an id.
  `INSERT INTO wiserfiles_enrollments (user_id, cohort_id, role, status, student_id)
   SELECT COALESCE(
            (SELECT e.user_id FROM wiserfiles_enrollments e
             WHERE e.student_id = gm.student_id AND e.student_id <> '' AND e.user_id <> ''
             ORDER BY e.joined_at DESC LIMIT 1),
            gm.user_id
          ),
          ch.id, 'student', 'active', gm.student_id
   FROM wiserfiles_group_members gm
   JOIN wiserfiles_cohorts ch ON ch.slug = 'csc111'
   WHERE gm.user_id IS NOT NULL AND gm.user_id <> ''
   ON CONFLICT (user_id, cohort_id) DO NOTHING`,

  // Enrol assistants as assessors (they assess but do not create/manage).
  `INSERT INTO wiserfiles_enrollments (user_id, cohort_id, role, status)
   SELECT ur.user_id, ch.id, 'assistant', 'active'
   FROM wiserfiles_user_roles ur
   JOIN wiserfiles_cohorts ch ON ch.slug = 'csc111'
   WHERE ur.role = 'assistant'
   ON CONFLICT (user_id, cohort_id) DO NOTHING`,

  // Record group members whose student number has no matching Clerk user id
  // so a later step can backfill them (do not invent user ids).
  `INSERT INTO wiserfiles_roster (cohort_id, student_id)
   SELECT ch.id, gm.student_id
   FROM wiserfiles_group_members gm
   JOIN wiserfiles_cohorts ch ON ch.slug = 'csc111'
   WHERE (gm.user_id IS NULL OR gm.user_id = '') AND gm.student_id <> ''
   ON CONFLICT (cohort_id, student_id) DO NOTHING`,

  // ── Phase 3: practical groups are sub-groupings within a course ──
  // A group belongs to exactly one course (nullable only for pre-migration
  // rows, which are backfilled below).
  `ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES wiserfiles_courses(id) ON DELETE CASCADE`,

  // Staff assignment: an assistant or lecturer is assigned to one or more
  // groups to teach/assess. Admin bypasses this (assesses everything).
  `CREATE TABLE IF NOT EXISTS wiserfiles_group_staff (
    group_id TEXT NOT NULL REFERENCES wiserfiles_groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'assistant',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (group_id, user_id)
  )`,

  // Backfill the existing (previously global) practical groups under CSC111,
  // resolved by code so the course id can differ between environments.
  `UPDATE wiserfiles_groups
   SET course_id = (SELECT id FROM wiserfiles_courses WHERE code = 'CSC111' AND institution = 'UNESWA' LIMIT 1)
   WHERE course_id IS NULL`,

  // Enrol any assistant-enrolled-in-a-course-cohort into every group of that
  // course, so Phase-3 group-scoped assessment still works for assistants who
  // were seeded before wiserfiles_group_staff existed.
  ASSISTANT_GROUP_STAFF_BACKFILL,

  // ── Course materials: lecture notes, links, and videos ──────────
  // A teacher-authored material scoped to a course. `kind` is 'note' (markdown
  // body), 'link', or 'video' (URL body). Students may read; teachers may write.
  `CREATE TABLE IF NOT EXISTS wiserfiles_course_materials (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES wiserfiles_courses(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'note',
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS wiserfiles_course_materials_course_created_idx
   ON wiserfiles_course_materials (course_id, created_at DESC)`,
];

let migrationPromise: Promise<void> | null = null;

export function ensureMigrated(): Promise<void> {
  if (!connectionString) {
    return Promise.reject(new Error("DATABASE_URL is not configured."));
  }
  if (!migrationPromise) {
    migrationPromise = (async () => {
      for (const sql of MIGRATIONS) {
        await db.query(sql);
      }
    })().catch((error) => {
      migrationPromise = null; // allow a retry on the next request
      throw error;
    });
  }
  return migrationPromise;
}
