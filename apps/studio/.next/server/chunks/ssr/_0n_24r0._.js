module.exports=[385695,a=>a.a(async(b,c)=>{try{var d=a.i(723862),e=a.i(874533),f=b([d]);function g(a){if(!a)return a;try{let b=new URL(a),c=b.hostname;if("localhost"===c||/^\d{1,3}(\.\d{1,3}){3}$/.test(c))return a;let d=(0,e.execSync)(`getent hosts ${c}`,{encoding:"utf8",timeout:3e3}).trim().split(/\s+/)[0];if(d)return b.hostname=d,b.toString()}catch{}return a}[d]=f.then?(await f)():f;let i=g(process.env.DATABASE_URL||""),j=h();function h(){i=g(process.env.DATABASE_URL||"");let a=new d.Pool({connectionString:i||"postgresql://localhost:5432/__missing__",max:10,idleTimeoutMillis:3e4,connectionTimeoutMillis:8e3,keepAlive:!0});return a.on("error",a=>{console.error("[db] pool error:",a instanceof Error?a.message:String(a)),j=h()}),a}let k={async query(a,b){for(let c=0;;c++)try{return await j.query(a,b)}catch(a){if(!(a instanceof Error?a.message:String(a)).includes("timeout exceeded when trying to connect")||(j=h(),c>=2))throw a;await new Promise(a=>setTimeout(a,700*(c+1)))}},connect:()=>j.connect()},l=`
  INSERT INTO wiserfiles_group_staff (group_id, user_id, role)
  SELECT g.id, e.user_id, 'assistant'
  FROM wiserfiles_enrollments e
  JOIN wiserfiles_cohorts c ON c.id = e.cohort_id
  JOIN wiserfiles_groups g ON g.course_id = c.course_id
  WHERE e.role = 'assistant' AND e.status = 'active'
  ON CONFLICT (group_id, user_id) DO NOTHING`,m=[`CREATE TABLE IF NOT EXISTS wiserfiles_research_projects (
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
  )`,`CREATE INDEX IF NOT EXISTS wiserfiles_research_projects_user_updated_idx
   ON wiserfiles_research_projects (user_id, updated_at DESC)`,`ALTER TABLE wiserfiles_research_projects
   ADD COLUMN IF NOT EXISTS revisions JSONB NOT NULL DEFAULT '[]'::jsonb`,`CREATE TABLE IF NOT EXISTS wiserfiles_collab_docs (
    project_id TEXT NOT NULL,
    file_path TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, file_path)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_collab_presence (
    user_id TEXT NOT NULL,
    project_id TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    color TEXT NOT NULL DEFAULT '#4ade80',
    cursor_pos INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, project_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_shared_projects (
    id TEXT PRIMARY KEY,
    data JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_user_secrets (
    user_id TEXT PRIMARY KEY,
    github_token TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,"ALTER TABLE wiserfiles_user_secrets ADD COLUMN IF NOT EXISTS github_installation_id TEXT",`CREATE TABLE IF NOT EXISTS wiserfiles_analytics (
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
  )`,"ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS country TEXT","ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS city TEXT","ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS user_id TEXT","ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS detail TEXT","ALTER TABLE wiserfiles_analytics ADD COLUMN IF NOT EXISTS duration_ms INTEGER",`CREATE TABLE IF NOT EXISTS wiserfiles_feedback (
    id SERIAL PRIMARY KEY,
    user_id TEXT,
    email TEXT,
    kind TEXT NOT NULL DEFAULT 'general',
    rating INTEGER,
    reason TEXT,
    message TEXT,
    path TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_user_roles (
    user_id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_ai_usage (
    user_key TEXT PRIMARY KEY,
    usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
    count INTEGER NOT NULL DEFAULT 0
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_project_invites (
    id SERIAL PRIMARY KEY,
    project_id TEXT NOT NULL,
    project_name TEXT NOT NULL DEFAULT '',
    invited_by TEXT NOT NULL,
    shared_with_email TEXT NOT NULL,
    access_level TEXT NOT NULL DEFAULT 'read',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_seasons (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    starts_at TIMESTAMPTZ NOT NULL,
    ends_at TIMESTAMPTZ NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_cohorts (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    join_code TEXT UNIQUE NOT NULL,
    season_id INTEGER REFERENCES wiserfiles_seasons(id) ON DELETE SET NULL,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_challenges (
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
  )`,"ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS test_mode TEXT NOT NULL DEFAULT 'io'","ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS sample_input TEXT NOT NULL DEFAULT ''",`CREATE TABLE IF NOT EXISTS wiserfiles_submissions (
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
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_challenge_solves (
    user_id TEXT NOT NULL,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    season_id INTEGER REFERENCES wiserfiles_seasons(id) ON DELETE SET NULL,
    points INTEGER NOT NULL DEFAULT 0,
    solved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, challenge_id, cohort_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_leaderboard_opt_in (
    user_id TEXT NOT NULL,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    opted_in BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (user_id, cohort_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_courses (
    id SERIAL PRIMARY KEY,
    code TEXT NOT NULL,
    title TEXT NOT NULL,
    institution TEXT NOT NULL DEFAULT '',
    owner_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (code, institution)
  )`,"ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES wiserfiles_courses(id) ON DELETE SET NULL","ALTER TABLE wiserfiles_research_projects ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES wiserfiles_courses(id) ON DELETE SET NULL","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS join_code_expires_at TIMESTAMPTZ","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS join_code_max_uses INTEGER","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS join_code_uses INTEGER NOT NULL DEFAULT 0",`CREATE TABLE IF NOT EXISTS wiserfiles_enrollments (
    user_id TEXT NOT NULL,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'student',
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    student_id TEXT,
    PRIMARY KEY (user_id, cohort_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_roster (
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    claimed_by TEXT,
    claimed_at TIMESTAMPTZ,
    PRIMARY KEY (cohort_id, student_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_problem_sets (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES wiserfiles_courses(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    due_at TIMESTAMPTZ,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_problem_set_challenges (
    problem_set_id INTEGER NOT NULL REFERENCES wiserfiles_problem_sets(id) ON DELETE CASCADE,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (problem_set_id, challenge_id)
  )`,"ALTER TABLE wiserfiles_submissions ADD COLUMN IF NOT EXISTS practice BOOLEAN NOT NULL DEFAULT FALSE","ALTER TABLE wiserfiles_submissions ADD COLUMN IF NOT EXISTS source_hash TEXT","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS slug TEXT","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS starts_at TIMESTAMPTZ","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS ends_at TIMESTAMPTZ","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS scoring_mode TEXT NOT NULL DEFAULT 'solve'","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT FALSE","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS prizes JSONB","CREATE UNIQUE INDEX IF NOT EXISTS wiserfiles_cohorts_slug_key ON wiserfiles_cohorts (slug) WHERE slug IS NOT NULL",`CREATE TABLE IF NOT EXISTS wiserfiles_contest_challenges (
    contest_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (contest_id, challenge_id)
  )`,"ALTER TABLE wiserfiles_challenge_solves ADD COLUMN IF NOT EXISTS wrong_attempts INTEGER NOT NULL DEFAULT 0","ALTER TABLE wiserfiles_challenge_solves ADD COLUMN IF NOT EXISTS penalty_minutes INTEGER","ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS freeze_at TIMESTAMPTZ","ALTER TABLE wiserfiles_enrollments ADD COLUMN IF NOT EXISTS is_disqualified BOOLEAN NOT NULL DEFAULT FALSE","ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS hints JSONB NOT NULL DEFAULT '[]'::jsonb","ALTER TABLE wiserfiles_challenges ADD COLUMN IF NOT EXISTS hint_cost INTEGER NOT NULL DEFAULT 5",`CREATE TABLE IF NOT EXISTS wiserfiles_hint_reveals (
    user_id TEXT NOT NULL,
    challenge_id INTEGER NOT NULL REFERENCES wiserfiles_challenges(id) ON DELETE CASCADE,
    cohort_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    hint_index INTEGER NOT NULL DEFAULT 0,
    cost INTEGER NOT NULL DEFAULT 0,
    revealed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, challenge_id, cohort_id, hint_index)
  )`,"ALTER TABLE wiserfiles_cohorts ADD COLUMN IF NOT EXISTS team_mode BOOLEAN NOT NULL DEFAULT FALSE",`CREATE TABLE IF NOT EXISTS wiserfiles_teams (
    id SERIAL PRIMARY KEY,
    contest_id INTEGER NOT NULL REFERENCES wiserfiles_cohorts(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    captain_user_id TEXT NOT NULL,
    join_code TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (contest_id, name)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_team_members (
    team_id INTEGER NOT NULL REFERENCES wiserfiles_teams(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (team_id, user_id)
  )`,"ALTER TABLE wiserfiles_challenge_solves ADD COLUMN IF NOT EXISTS team_id INTEGER","ALTER TABLE wiserfiles_submissions ADD COLUMN IF NOT EXISTS team_id INTEGER",`CREATE TABLE IF NOT EXISTS wiserfiles_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    schedule TEXT NOT NULL DEFAULT '',
    capacity INTEGER NOT NULL DEFAULT 50,
    session_count INTEGER NOT NULL DEFAULT 4,
    test_count INTEGER NOT NULL DEFAULT 1,
    exam_count INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,"ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS session_count INTEGER NOT NULL DEFAULT 4","ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS test_count INTEGER NOT NULL DEFAULT 1","ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS exam_count INTEGER NOT NULL DEFAULT 1","UPDATE wiserfiles_groups SET test_count = 3 WHERE test_count = 1",`CREATE TABLE IF NOT EXISTS wiserfiles_group_members (
    user_id TEXT NOT NULL,
    group_id TEXT NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    surname TEXT NOT NULL DEFAULT '',
    programme TEXT NOT NULL DEFAULT '',
    student_id TEXT NOT NULL DEFAULT '',
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, group_id)
  )`,"ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS name TEXT NOT NULL DEFAULT ''","ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS surname TEXT NOT NULL DEFAULT ''","ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS programme TEXT NOT NULL DEFAULT ''","ALTER TABLE wiserfiles_group_members ADD COLUMN IF NOT EXISTS student_id TEXT NOT NULL DEFAULT ''",`CREATE TABLE IF NOT EXISTS wiserfiles_group_sessions (
    id SERIAL PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES wiserfiles_groups(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    max_marks INTEGER NOT NULL DEFAULT 10,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,"ALTER TABLE wiserfiles_group_sessions ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'practical'",`CREATE TABLE IF NOT EXISTS wiserfiles_assessment_marks (
    session_id INTEGER NOT NULL REFERENCES wiserfiles_group_sessions(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    score NUMERIC,
    PRIMARY KEY (session_id, student_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_assessment_tests (
    group_id TEXT NOT NULL REFERENCES wiserfiles_groups(id) ON DELETE CASCADE,
    student_id TEXT NOT NULL,
    score NUMERIC,
    PRIMARY KEY (group_id, student_id)
  )`,`CREATE TABLE IF NOT EXISTS wiserfiles_group_switch_log (
    id SERIAL PRIMARY KEY,
    user_id TEXT NOT NULL,
    student_id TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    surname TEXT NOT NULL DEFAULT '',
    from_group_id TEXT NOT NULL,
    to_group_id TEXT NOT NULL,
    switched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE INDEX IF NOT EXISTS wiserfiles_group_switch_log_at_idx
   ON wiserfiles_group_switch_log (switched_at DESC)`,"ALTER TABLE wiserfiles_cohorts ALTER COLUMN join_code DROP NOT NULL",`INSERT INTO wiserfiles_settings (key, value) VALUES ('lecturer_email_domains', 'uneswa.ac.sz')
   ON CONFLICT (key) DO NOTHING`,`INSERT INTO wiserfiles_courses (code, title, institution, owner_id)
   VALUES ('CSC111', 'Introduction to Computer Science', 'UNESWA', 'system')
   ON CONFLICT (code, institution) DO NOTHING`,`INSERT INTO wiserfiles_cohorts (name, join_code, slug, course_id, created_by)
   SELECT 'CSC111', NULL, 'csc111', c.id, 'system'
   FROM wiserfiles_courses c
   WHERE c.code = 'CSC111' AND c.institution = 'UNESWA'
     AND NOT EXISTS (SELECT 1 FROM wiserfiles_cohorts WHERE slug = 'csc111')`,`INSERT INTO wiserfiles_enrollments (user_id, cohort_id, role, status, student_id)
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
   ON CONFLICT (user_id, cohort_id) DO NOTHING`,`INSERT INTO wiserfiles_enrollments (user_id, cohort_id, role, status)
   SELECT ur.user_id, ch.id, 'assistant', 'active'
   FROM wiserfiles_user_roles ur
   JOIN wiserfiles_cohorts ch ON ch.slug = 'csc111'
   WHERE ur.role = 'assistant'
   ON CONFLICT (user_id, cohort_id) DO NOTHING`,`INSERT INTO wiserfiles_roster (cohort_id, student_id)
   SELECT ch.id, gm.student_id
   FROM wiserfiles_group_members gm
   JOIN wiserfiles_cohorts ch ON ch.slug = 'csc111'
   WHERE (gm.user_id IS NULL OR gm.user_id = '') AND gm.student_id <> ''
   ON CONFLICT (cohort_id, student_id) DO NOTHING`,"ALTER TABLE wiserfiles_groups ADD COLUMN IF NOT EXISTS course_id INTEGER REFERENCES wiserfiles_courses(id) ON DELETE CASCADE",`CREATE TABLE IF NOT EXISTS wiserfiles_group_staff (
    group_id TEXT NOT NULL REFERENCES wiserfiles_groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'assistant',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (group_id, user_id)
  )`,`UPDATE wiserfiles_groups
   SET course_id = (SELECT id FROM wiserfiles_courses WHERE code = 'CSC111' AND institution = 'UNESWA' LIMIT 1)
   WHERE course_id IS NULL`,l,`CREATE TABLE IF NOT EXISTS wiserfiles_course_materials (
    id SERIAL PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES wiserfiles_courses(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'note',
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,`CREATE INDEX IF NOT EXISTS wiserfiles_course_materials_course_created_idx
   ON wiserfiles_course_materials (course_id, created_at DESC)`],n=null;a.s(["db",0,k,"ensureMigrated",0,function(){return i?(n||(n=(async()=>{for(let a of m)await k.query(a)})().catch(a=>{throw n=null,a})),n):Promise.reject(Error("DATABASE_URL is not configured."))}]),c()}catch(a){c(a)}},!1),516477,a=>{"use strict";a.i(348917);var b=a.i(813958),c=a.i(524202),d=a.i(675582),e=a.i(63365);let f=new(a.i(478500)).AsyncLocalStorage;var g=a.i(154772);let h=async()=>{var a,h;let i;try{let a=await (0,c.buildRequestLike)(),d=(0,e.getHeader)(a,b.constants.Headers.ClerkRequestData);i=(0,g.decryptClerkRequestData)(d)}catch(a){if(a&&(0,c.isPrerenderingBailout)(a)||a&&(0,c.isClerkUseCacheError)(a))throw a}let j=null!=(h=null==(a=f.getStore())?void 0:a.get("requestData"))?h:i;return(null==j?void 0:j.secretKey)||(null==j?void 0:j.publishableKey)?(0,d.createClerkClientWithOptions)(j):(0,d.createClerkClientWithOptions)({})};a.s(["clerkClient",0,h],516477)},512512,a=>a.a(async(b,c)=>{try{var d=a.i(385695),e=a.i(516477);a.i(876010);var f=b([d]);async function g(a){await (0,d.ensureMigrated)();let b=await d.db.query("SELECT role FROM wiserfiles_user_roles WHERE user_id = $1",[a]);return b.rows[0]?.role||"user"}async function h(a){try{let b=await (0,e.clerkClient)(),c=await b.users.getUser(a),d=c.primaryEmailAddress?.emailAddress||"";return c.primaryEmailAddress?.verification?.status==="verified"?d:""}catch{return""}}[d]=f.then?(await f)():f;let l="uneswa.ac.sz";async function i(){await (0,d.ensureMigrated)();let a=await d.db.query("SELECT value FROM wiserfiles_settings WHERE key = $1",["lecturer_email_domains"]);return 0===a.rows.length?l:a.rows[0]?.value??l}async function j(a){let b=await g(a);if("admin"===b)return!0;let c=await h(a);if(!c)return!1;let d=(await i()).split(",").map(a=>a.trim().toLowerCase()).filter(Boolean);return!!d.length&&d.some(a=>c.toLowerCase().endsWith(a))}async function k(a,b){if(await j(a))return!0;let c=await d.db.query("SELECT owner_id FROM wiserfiles_courses WHERE id = $1",[b]);return c.rows[0]?.owner_id===a||(await d.db.query(`SELECT 1 FROM wiserfiles_enrollments e
     JOIN wiserfiles_cohorts c ON c.id = e.cohort_id
     WHERE c.course_id = $1 AND e.user_id = $2 AND e.role = 'lecturer'`,[b,a])).rows.length>0}a.s(["isCourseTeacher",0,k]),c()}catch(a){c(a)}},!1),481955,a=>{"use strict";a.s(["default",()=>b]);let b=(0,a.i(211857).registerClientReference)(function(){throw Error("Attempted to call the default export of [project]/apps/studio/components/course-dashboard.tsx <module evaluation> from the server, but it's on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.")},"[project]/apps/studio/components/course-dashboard.tsx <module evaluation>","default")},130604,a=>{"use strict";a.s(["default",()=>b]);let b=(0,a.i(211857).registerClientReference)(function(){throw Error("Attempted to call the default export of [project]/apps/studio/components/course-dashboard.tsx from the server, but it's on the client. It's not possible to invoke a client function from the server, it can only be rendered as a Component or passed to props of a Client Component.")},"[project]/apps/studio/components/course-dashboard.tsx","default")},262337,a=>{"use strict";a.i(481955);var b=a.i(130604);a.n(b)},370712,a=>a.a(async(b,c)=>{try{var d=a.i(907997),e=a.i(105072);a.i(570396);var f=a.i(673727),g=a.i(385695),h=a.i(512512),i=a.i(262337),j=b([g,h]);async function k({params:a}){let{courseId:b}=await a,c=Number(b);(!Number.isInteger(c)||c<=0)&&(0,f.notFound)();let{userId:j}=await (0,e.auth)();j||(0,f.redirect)("/research-studio"),await (0,g.ensureMigrated)();let l=await g.db.query("SELECT id, code, title, institution FROM wiserfiles_courses WHERE id = $1",[c]);l.rows.length||(0,f.notFound)();let m=l.rows[0],n=await (0,h.isCourseTeacher)(j,c),o=await g.db.query(`SELECT e.role
     FROM wiserfiles_enrollments e
     JOIN wiserfiles_cohorts c ON c.id = e.cohort_id
     WHERE c.course_id = $1 AND e.user_id = $2 AND e.status = 'active'
     ORDER BY e.joined_at DESC LIMIT 1`,[c,j]);n||o.rows.length||(0,f.redirect)("/research-studio");let p=(await g.db.query(`SELECT id,
            join_code,
            (SELECT COUNT(*)::int FROM wiserfiles_enrollments e
              WHERE e.cohort_id = wiserfiles_cohorts.id AND e.status = 'active') AS member_count
     FROM wiserfiles_cohorts
     WHERE course_id = $1
     ORDER BY id LIMIT 1`,[c])).rows[0]??null;return(0,d.jsx)(i.default,{course:m,memberCount:p?Number(p.member_count):0,joinCode:n&&p?p.join_code:null,isTeacher:n,role:o.rows[0]?.role??null})}[g,h]=j.then?(await j)():j,a.s(["default",0,k,"dynamic",0,"force-dynamic","runtime",0,"nodejs"]),c()}catch(a){c(a)}},!1),53242,a=>{a.n(a.i(370712))}];

//# sourceMappingURL=_0n_24r0._.js.map