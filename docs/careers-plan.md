# Careers section and hiring panel: implementation guide

Status: plan only. No app code, no Railway resources exist yet.
Audience: the engineer who builds this. Build exactly what is written here; where you must deviate, note it in the PR.

Contents

1. Scope and key decisions
2. Facts verified before planning
3. Architecture
4. Dependencies
5. Environment variables
6. Railway and Vercel setup
7. Database schema (DDL)
8. Migrations and scripts
9. File and folder layout
10. Route map
11. Rendering, caching and SEO
12. Public careers experience
13. Apply flow
14. Storage (resumes)
15. Authentication and sessions
16. Admin panel
17. Validation rules
18. Security rules
19. Privacy and retention
20. Design notes
21. Emails (later)
22. Phased build order
23. Test checklist
24. Open questions for the owner

---

## 1. Scope and key decisions

| Topic | Decision |
| --- | --- |
| Public pages | `/careers` (list with filters) and `/careers/[slug]` (full job ad plus apply form on the same page). |
| Admin panel | `/bodhidesk`, email + password login, roles `owner` and `hr`. |
| Hosting | App stays on Vercel. New Railway project `bodhinox-connect-website` holds Postgres and one Storage Bucket. |
| DB client | `postgres` (postgres.js), raw SQL with tagged templates. No ORM. |
| Migrations | Plain numbered `.sql` files in `db/migrations`, run by a small local script. Never during the Vercel build. |
| Password hashing | Node built-in `crypto.scrypt`. No native or third-party hashing package. |
| Sessions | Opaque random token in an httpOnly cookie, SHA-256 of it stored in Postgres. 8 h idle timeout, 7 day absolute. |
| Upload path | Server-side upload through one route handler, resume capped at 3 MB (under Vercel's 4.5 MB request limit). No presigned PUT, so no bucket CORS setup and no upload URL is ever given to the public. |
| Download path | Auth-checked route handler that 302-redirects to a 60 second presigned GET URL. ZIP is streamed by a route handler. |
| Middleware | None. This Next.js version calls it `proxy.ts`; we do not add one. Every admin page, action and handler checks the session itself. |
| Public rendering | ISR: `revalidate = 300` plus `revalidatePath` from admin actions. Site still builds and runs with no DB env. |
| Closed jobs | URL keeps working (200) with a "closed" notice, no form, no JobPosting JSON-LD, `noindex`, out of the sitemap. Draft and deleted jobs are 404. |
| Spam | Honeypot, per-IP and per-email rate limits in Postgres, one application per email per job. No CAPTCHA. |
| Owner bootstrap | `npm run admin:create`, run by the owner in their own terminal with hidden password input. |
| Extra admins | Owner creates the admin, the panel shows a one-time set-password link (48 h) to copy and send. No one types another person's password. |
| Candidate statuses | `new`, `shortlisted`, `interview_scheduled`, `qualified`, `rejected`, `on_hold`, `withdrawn`, `hired`. |

Out of scope for this build: emails, CAPTCHA, antivirus scanning, CSV export page, candidate self-service portal, multi-language.

---

## 2. Facts verified before planning

From `node_modules/next/dist/docs/` (Next.js 16.4.3). Re-read the named file before using each API.

| Fact | Source file |
| --- | --- |
| `middleware.ts` is deprecated and renamed `proxy.ts`; it runs on the Node.js runtime. Docs say never rely on it alone for auth. | `01-app/03-api-reference/03-file-conventions/proxy.md` |
| `cacheComponents` is not enabled in this repo, so the previous caching model applies: `export const revalidate`, `export const dynamic`, `revalidatePath`, `unstable_cache`. | `01-app/02-guides/caching-without-cache-components.md` |
| `revalidatePath('/careers/[slug]', 'page')` needs the `type` argument for dynamic segments. Callable from Server Functions and Route Handlers. | `01-app/03-api-reference/04-functions/revalidatePath.md` |
| `revalidateTag(tag)` with one argument is deprecated (needs a profile). We use `revalidatePath` only. | `01-app/03-api-reference/04-functions/revalidateTag.md` |
| `cookies()` is async. Cookies can be set or deleted only in Server Functions and Route Handlers, not during page render. Reading it makes a route dynamic. | `01-app/03-api-reference/04-functions/cookies.md` |
| Server Actions: built-in CSRF check compares `Origin` host with `x-forwarded-host`/`host`; default body limit 1 MB; they are public POST endpoints, so each must check auth itself. | `.../05-config/01-next-config-js/serverActions.md`, `01-app/02-guides/data-security.md` |
| `sitemap.ts` is a cached special Route Handler; it can be `async`. | `.../03-file-conventions/01-metadata/sitemap.md` |
| GET Route Handlers are dynamic by default. `maxDuration` is a route segment config. | `.../03-file-conventions/route.md`, `.../02-route-segment-config/maxDuration.md` |
| `connection()` exists to force request-time rendering; not needed here because admin pages read cookies. | `.../04-functions/connection.md` |

From docs.railway.com (Storage Buckets, Uploading & Serving Files, PostgreSQL):

| Fact | Consequence |
| --- | --- |
| Buckets are private only; public buckets are not supported. | Matches the requirement. Access is by credentials or presigned URL. |
| S3-compatible: Put, Get, Head, Delete, List, Copy, presigned URLs (up to 90 days), multipart. No lifecycle rules, versioning or server-side encryption options. | Retention deletes must be done by our code. |
| Credentials variables on the bucket: `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, `REGION` (example `auto`), `ENDPOINT` (example `https://t3.storageapi.dev`). | Map to our `S3_*` env vars. |
| Virtual-hosted-style URLs by default; the Credentials tab says if a bucket needs path-style. | `S3_FORCE_PATH_STYLE` env switch. |
| Bucket egress and API operations are free; storage is $0.015 per GB-month. | Presigned downloads cost nothing on Railway. |
| Browser uploads with presigned URLs need CORS configured on the bucket. | Avoided by uploading server-side. |
| Each Railway environment gets its own bucket instance and credentials. | A `dev` environment gives isolated test storage. |
| Bucket regions available: `sjc`, `iad`, `ams`, `sin`. Region cannot be changed later. | Create in `sin` (closest to India). |
| Postgres is private by default. Adding Public Access creates a TCP proxy and a `DATABASE_PUBLIC_URL` variable. Proxy traffic is billed as egress. Image is SSL-enabled. | Vercel must use `DATABASE_PUBLIC_URL` with TLS. |
| A deleted bucket is restorable for 52 hours. | Note for the owner. |

---

## 3. Architecture

```
Browser (candidate)                     Browser (admin)
   |  GET /careers, /careers/[slug]        |  /bodhidesk/* (dynamic, no-store)
   |  POST /api/careers/apply (multipart)  |  Server Actions, file route handlers
   v                                       v
            Next.js on Vercel (Node.js runtime, region sin1)
                 |                          |
   postgres.js over TLS            AWS SDK v3 S3 client
                 v                          v
   Railway Postgres (TCP proxy)     Railway Storage Bucket (private)
                                            ^
            admin browser follows a 60 s presigned GET for one resume
```

Rules of the design:

- All database and bucket code lives under `lib/server/**` and is imported only by server code.
- Public pages never read cookies or headers, so they stay ISR.
- Admin pages always read the session cookie, so they are always dynamic and never cached.
- Bucket object keys are generated by the server and never contain user input.

---

## 4. Dependencies

Add exactly these. Pin exact versions like the existing `package.json` does.

| Package | Type | Why |
| --- | --- | --- |
| `postgres` | dep | Postgres client. Zero dependencies, tagged-template queries are parameterised by construction, works in Vercel Node functions and plain Node scripts. Chosen over `pg` (more boilerplate) and Drizzle/Prisma (an ORM and codegen are not justified for ten tables). |
| `zod` (v4) | dep | One schema per form, shared by client and server validation. |
| `@aws-sdk/client-s3` | dep | PutObject, HeadObject, GetObject, DeleteObject(s), ListObjectsV2 against the Railway bucket. |
| `@aws-sdk/s3-request-presigner` | dep | 60 second presigned GET URLs for admin downloads. |
| `client-zip` | dep | Streaming ZIP writer built on Web Streams, zero dependencies, store-only (PDF and DOCX are already compressed). Returns a `Response` we can return from a route handler. If it fails under the Node runtime, fall back to `fflate`'s streaming `Zip` class. |
| `server-only` | dep | `import "server-only"` guard on server modules. |

Not added, and why:

- No `bcryptjs`/`argon2`: `crypto.scrypt` is built in, memory-hard, and has no native binary to break on Vercel.
- No auth library: one role model, one cookie, about 150 lines.
- No Markdown or rich text library: job text uses a tiny "light text" format (section 12.4) rendered by our own function, so no HTML from the database is ever injected.
- No email, CAPTCHA or upload SDK.

---

## 5. Environment variables

All are server-only (no `NEXT_PUBLIC_` prefix). Add them, empty, to `.env.example` with comments. `.env.local` is already gitignored.

| Variable | Value | Required for |
| --- | --- | --- |
| `DATABASE_URL` | The value of Railway's `DATABASE_PUBLIC_URL` (TCP proxy host). Not the private `DATABASE_URL`. | Everything dynamic |
| `S3_ENDPOINT` | Bucket `ENDPOINT`, e.g. `https://t3.storageapi.dev` | Resumes |
| `S3_REGION` | Bucket `REGION`, e.g. `auto` | Resumes |
| `S3_BUCKET` | Bucket `BUCKET` (the S3 name with hash, not the display name) | Resumes |
| `S3_ACCESS_KEY_ID` | Bucket `ACCESS_KEY_ID` | Resumes |
| `S3_SECRET_ACCESS_KEY` | Bucket `SECRET_ACCESS_KEY` | Resumes |
| `S3_FORCE_PATH_STYLE` | `true` only if the bucket's Credentials tab says path-style. Default unset. | Optional |
| `APP_SECRET` | 32+ random bytes, base64. Used as the HMAC key for hashing IP addresses. Generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`; different per environment. | Rate limits, audit |

`lib/server/env.ts` reads them once and exports:

- `isDbConfigured()`: true when `DATABASE_URL` is set.
- `isStorageConfigured()`: true when all five `S3_*` values are set.
- `requireEnv(name)`: throws a clear error naming the missing variable.

Behaviour with nothing set (must be tested, see section 23):

| Area | Behaviour |
| --- | --- |
| `next build` | Succeeds. No DB connection is attempted. |
| `/careers` | Renders with the empty state ("No open roles right now"). |
| `/careers/[slug]` | 404. |
| `sitemap.xml` | Static routes only. |
| `POST /api/careers/apply` | 503 JSON `{ error: "unavailable" }`. |
| `/bodhidesk/*` | A plain "Hiring panel is not configured" page (still noindex). No crash. |

---

## 6. Railway and Vercel setup

To be performed by the builder with the Railway tools or CLI, at the start of Phase 1. Never print secret values in chat, commit messages or logs. Write them straight to `.env.local` and to Vercel.

### 6.1 Railway

1. Create project `bodhinox-connect-website` (private, default environment `production`).
2. Add Postgres from the `postgres` template to `production`. Place it in the Singapore region.
3. On the Postgres service: Settings, Networking, add Public Access (creates the TCP proxy). Confirm the `DATABASE_PUBLIC_URL` variable now exists.
4. Create a bucket named `resumes` in region `sin` in `production`.
5. Create a second environment `dev` by duplicating `production`. It gets its own Postgres instance and its own bucket instance with separate credentials. Enable Public Access on the `dev` Postgres too. (See open question 1 if the owner wants to skip this.)
6. Turn on Railway's native volume Backups for the `production` Postgres (daily).
7. Read, per environment: Postgres `DATABASE_PUBLIC_URL`; bucket `ENDPOINT`, `REGION`, `BUCKET`, `ACCESS_KEY_ID`, `SECRET_ACCESS_KEY`, and the URL style shown in the Credentials tab.

### 6.2 Vercel (project `bodhinox-connect`)

| Vercel environment | Gets values from |
| --- | --- |
| Production | Railway `production` |
| Preview | Railway `dev` |
| Development / `.env.local` | Railway `dev` |

1. Add all variables from section 5 to Production and to Preview (`vercel env add NAME production` and `... preview`, value piped from stdin, or the Vercel dashboard). Mark them Sensitive.
2. Generate a separate `APP_SECRET` for each environment.
3. Add `vercel.json` at the repo root with `{ "regions": ["sin1"] }` so functions run next to the database. Static pages are unaffected.
4. Write the `dev` values to `.env.local`.
5. Redeploy after adding variables (env changes apply only to new deployments).

### 6.3 Order of first deployment

1. Railway resources and env vars in place.
2. `npm run db:migrate` against `dev`, then against `production` (section 8).
3. Push code. Vercel builds and deploys.
4. Owner runs `npm run admin:create` against production from their own terminal (section 8.3).
5. Owner signs in at `/bodhidesk/login` and posts the first job.

---

## 7. Database schema (DDL)

Put this, as written, in `db/migrations/0001_init.sql`. Conventions: `uuid` primary keys from `gen_random_uuid()`, `timestamptz` everywhere, enums as `text` plus `CHECK` (easier to change than Postgres enum types), emails as `citext`.

```sql
CREATE EXTENSION IF NOT EXISTS citext;

CREATE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ---------------------------------------------------------------- admins
CREATE TABLE admins (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email               citext NOT NULL UNIQUE,
  name                text   NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  role                text   NOT NULL CHECK (role IN ('owner', 'hr')),
  password_hash       text,                       -- NULL until the invite link is used
  is_active           boolean NOT NULL DEFAULT true,
  last_login_at       timestamptz,
  password_changed_at timestamptz,
  created_by          uuid REFERENCES admins(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER admins_updated BEFORE UPDATE ON admins
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- -------------------------------------------------------------- sessions
CREATE TABLE sessions (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id     uuid  NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  token_hash   bytea NOT NULL UNIQUE,             -- sha256(raw cookie token)
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL,              -- absolute expiry
  ip_hash      text,
  user_agent   text
);
CREATE INDEX sessions_admin_idx   ON sessions (admin_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);

-- one-time links: invite (first password) and reset
CREATE TABLE admin_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id   uuid  NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  purpose    text  NOT NULL CHECK (purpose IN ('invite', 'reset')),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at    timestamptz,
  created_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_tokens_admin_idx ON admin_tokens (admin_id);

-- ----------------------------------------------------------- rate limits
-- One row per counted event. scope examples:
--   login_fail_email, login_fail_ip, apply_ip, apply_email, setpw_ip
-- key is an HMAC (ip) or lower-cased email; never a raw IP.
CREATE TABLE rate_limit_hits (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  scope      text NOT NULL,
  key        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rate_limit_hits_lookup_idx ON rate_limit_hits (scope, key, created_at DESC);

-- ------------------------------------------------------------------ jobs
-- Human-readable job IDs: BXC-<year>-<4 digits>, counter restarts each year.
CREATE TABLE job_counters (
  year    int PRIMARY KEY,
  last_no int NOT NULL
);

CREATE TABLE jobs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_code    text NOT NULL UNIQUE CHECK (job_code ~ '^BXC-[0-9]{4}-[0-9]{4,}$'),
  slug        text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) BETWEEN 3 AND 80),
  status      text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'closed')),

  title       text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 100),
  department  text NOT NULL,
  employment_type text NOT NULL CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'internship')),
  work_mode   text NOT NULL CHECK (work_mode IN ('onsite', 'hybrid', 'remote')),

  -- [{ "city": "Hyderabad", "region": "Telangana", "country": "IN" }, ...]
  locations        jsonb  NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(locations) = 'array'),
  -- ISO 3166-1 alpha-2 codes a remote hire may live in
  remote_countries text[] NOT NULL DEFAULT '{}',

  internship_paid  boolean,                       -- required for internships
  duration_value   int  CHECK (duration_value > 0),
  duration_unit    text CHECK (duration_unit IN ('weeks', 'months')),

  experience_min_years numeric(3,1) NOT NULL DEFAULT 0 CHECK (experience_min_years >= 0),
  experience_max_years numeric(3,1),

  comp_min      int CHECK (comp_min >= 0),        -- whole currency units
  comp_max      int,
  comp_currency char(3) NOT NULL DEFAULT 'INR',
  comp_period   text CHECK (comp_period IN ('hour', 'month', 'year')),
  comp_visible  boolean NOT NULL DEFAULT true,    -- false hides pay from the page and JSON-LD
  comp_note     text CHECK (char_length(comp_note) <= 120),

  openings      int NOT NULL DEFAULT 1 CHECK (openings >= 1),

  summary           text   NOT NULL CHECK (char_length(summary) BETWEEN 50 AND 300),
  description       text   NOT NULL,              -- light text format
  responsibilities  text[] NOT NULL DEFAULT '{}',
  requirements      text[] NOT NULL DEFAULT '{}',
  nice_to_haves     text[] NOT NULL DEFAULT '{}',
  skills            text[] NOT NULL DEFAULT '{}',
  benefits          text[] NOT NULL DEFAULT '{}',
  interview_process text[] NOT NULL DEFAULT '{}',
  education         text CHECK (char_length(education) <= 200),
  education_level   text CHECK (education_level IN
                      ('high_school', 'diploma', 'bachelors', 'masters', 'certificate')),
  work_schedule     text CHECK (char_length(work_schedule) <= 120),

  application_deadline date,                      -- last day to apply, inclusive, IST
  start_date           date,

  posted_at  timestamptz,                         -- set the first time status becomes 'open'
  closed_at  timestamptz,
  created_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  updated_by uuid REFERENCES admins(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT jobs_experience_range CHECK (experience_max_years IS NULL OR experience_max_years >= experience_min_years),
  CONSTRAINT jobs_comp_range       CHECK (comp_max IS NULL OR comp_min IS NULL OR comp_max >= comp_min),
  CONSTRAINT jobs_comp_period      CHECK ((comp_min IS NULL AND comp_max IS NULL) OR comp_period IS NOT NULL),
  CONSTRAINT jobs_duration_pair    CHECK ((duration_value IS NULL) = (duration_unit IS NULL)),
  CONSTRAINT jobs_internship_rules CHECK (
    employment_type <> 'internship'
    OR (internship_paid IS NOT NULL AND duration_value IS NOT NULL
        AND (internship_paid OR (comp_min IS NULL AND comp_max IS NULL)))
  ),
  CONSTRAINT jobs_paid_flag_scope  CHECK (employment_type = 'internship' OR internship_paid IS NULL),
  -- everything a published ad needs; drafts may be incomplete
  CONSTRAINT jobs_publishable CHECK (
    status = 'draft' OR (
      posted_at IS NOT NULL
      AND cardinality(responsibilities) >= 1
      AND cardinality(requirements) >= 1
      AND char_length(description) >= 100
      AND (work_mode = 'remote' OR jsonb_array_length(locations) >= 1)
      AND (work_mode <> 'remote' OR cardinality(remote_countries) >= 1)
    )
  )
);
CREATE TRIGGER jobs_updated BEFORE UPDATE ON jobs
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX jobs_status_posted_idx ON jobs (status, posted_at DESC);

-- ---------------------------------------------------------- applications
CREATE SEQUENCE application_ref_seq START 1;      -- ref_code = 'BXA-' || year || '-' || lpad(n, 5, '0')

CREATE TABLE applications (
  id        uuid PRIMARY KEY,                     -- generated by the app before upload
  ref_code  text NOT NULL UNIQUE,
  job_id    uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  status    text NOT NULL DEFAULT 'new' CHECK (status IN
              ('new', 'shortlisted', 'interview_scheduled', 'qualified',
               'rejected', 'on_hold', 'withdrawn', 'hired')),
  status_changed_at timestamptz NOT NULL DEFAULT now(),

  full_name        text   NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 80),
  email            citext NOT NULL CHECK (char_length(email) <= 254),
  phone            text   NOT NULL CHECK (char_length(phone) <= 25),
  current_location text   NOT NULL CHECK (char_length(current_location) <= 80),
  current_title    text   CHECK (char_length(current_title) <= 80),
  current_company  text   CHECK (char_length(current_company) <= 80),
  experience_years numeric(3,1) NOT NULL CHECK (experience_years BETWEEN 0 AND 50),
  linkedin_url     text   CHECK (char_length(linkedin_url) <= 300),
  portfolio_url    text   CHECK (char_length(portfolio_url) <= 300),
  notice_period    text   NOT NULL CHECK (notice_period IN
                     ('immediate', '15_days', '30_days', '60_days', '90_days', 'more_than_90')),
  expected_salary  text   CHECK (char_length(expected_salary) <= 60),
  cover_note       text   CHECK (char_length(cover_note) <= 2000),

  consent_at      timestamptz NOT NULL,
  consent_version text NOT NULL,                  -- PAGE_DATES['/privacy'] at submit time
  ip_hash         text,
  user_agent      text CHECK (char_length(user_agent) <= 400),

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT applications_one_per_job UNIQUE (job_id, email)
);
CREATE TRIGGER applications_updated BEFORE UPDATE ON applications
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX applications_job_status_idx ON applications (job_id, status);
CREATE INDEX applications_status_idx     ON applications (status, status_changed_at DESC);
CREATE INDEX applications_created_idx    ON applications (created_at DESC);
CREATE INDEX applications_email_idx      ON applications (email);

-- file metadata; the bytes live in the bucket
CREATE TABLE resumes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL UNIQUE REFERENCES applications(id) ON DELETE CASCADE,
  object_key     text NOT NULL UNIQUE,
  original_name  text NOT NULL CHECK (char_length(original_name) <= 120),   -- already sanitised
  file_type      text NOT NULL CHECK (file_type IN ('pdf', 'doc', 'docx')), -- from magic bytes
  content_type   text NOT NULL,
  size_bytes     int  NOT NULL CHECK (size_bytes BETWEEN 1 AND 3145728),
  sha256         text NOT NULL CHECK (char_length(sha256) = 64),
  uploaded_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE interviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  round_no       int  NOT NULL CHECK (round_no >= 1),
  scheduled_at   timestamptz NOT NULL,
  duration_min   int  NOT NULL DEFAULT 45 CHECK (duration_min BETWEEN 10 AND 480),
  mode           text NOT NULL CHECK (mode IN ('video', 'phone', 'in_person')),
  meeting_link   text CHECK (char_length(meeting_link) <= 500),
  location       text CHECK (char_length(location) <= 200),
  interviewer    text NOT NULL CHECK (char_length(interviewer) BETWEEN 2 AND 120),
  notes          text CHECK (char_length(notes) <= 2000),
  outcome        text NOT NULL DEFAULT 'pending' CHECK (outcome IN
                   ('pending', 'passed', 'failed', 'no_show', 'cancelled')),
  created_by     uuid REFERENCES admins(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (application_id, round_no),
  CONSTRAINT interviews_where CHECK (
    (mode = 'video' AND meeting_link IS NOT NULL)
    OR (mode = 'in_person' AND location IS NOT NULL)
    OR mode = 'phone'
  )
);
CREATE TRIGGER interviews_updated BEFORE UPDATE ON interviews
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX interviews_upcoming_idx ON interviews (scheduled_at) WHERE outcome = 'pending';

CREATE TABLE application_notes (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  admin_id       uuid REFERENCES admins(id) ON DELETE SET NULL,
  body           text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER application_notes_updated BEFORE UPDATE ON application_notes
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE INDEX application_notes_app_idx ON application_notes (application_id, created_at);

-- status history timeline; one row per thing that happened to a candidate
CREATE TABLE application_events (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  type           text NOT NULL CHECK (type IN
                   ('applied', 'status_changed', 'note_added', 'note_deleted',
                    'interview_scheduled', 'interview_updated', 'interview_outcome',
                    'resume_deleted')),
  from_status    text,
  to_status      text,
  detail         jsonb NOT NULL DEFAULT '{}'::jsonb,   -- reason, interview id, round, etc.
  actor_admin_id uuid REFERENCES admins(id) ON DELETE SET NULL,  -- NULL = candidate/system
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX application_events_app_idx ON application_events (application_id, created_at);

-- ------------------------------------------------------------- audit log
-- Survives deletion of the thing it describes: no foreign keys to jobs/applications.
-- Never store candidate name, email or phone in detail.
CREATE TABLE admin_audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  admin_id    uuid REFERENCES admins(id) ON DELETE SET NULL,
  admin_email text,                                 -- snapshot
  action      text NOT NULL,                        -- e.g. 'login', 'job.publish', 'resume.download'
  entity_type text,                                 -- 'job' | 'application' | 'resume' | 'admin' | NULL
  entity_id   text,
  entity_label text,                                -- job_code or ref_code
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash     text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX admin_audit_log_created_idx ON admin_audit_log (created_at DESC);
CREATE INDEX admin_audit_log_entity_idx  ON admin_audit_log (entity_type, entity_id);
```

Notes on the schema:

- Next job code, inside the transaction that inserts the job:
  `INSERT INTO job_counters (year, last_no) VALUES ($year, 1) ON CONFLICT (year) DO UPDATE SET last_no = job_counters.last_no + 1 RETURNING last_no`, then format `BXC-${year}-${String(n).padStart(4, "0")}`. Year is the current year in IST. The row lock makes it race-free and gapless.
- `ref_code` uses `nextval('application_ref_seq')`; gaps are fine.
- A job is "accepting applications" when `status = 'open' AND (application_deadline IS NULL OR application_deadline >= (now() AT TIME ZONE 'Asia/Kolkata')::date)`. Put this in one SQL fragment/helper and reuse it everywhere (list, detail, apply, sitemap).
- Department values are validated in zod against a list in `content/careers.ts`, not in SQL, so the list can change without a migration.

---

## 8. Migrations and scripts

All scripts are plain `.mjs` (run by Node 24 directly, no build step, no `tsx`). They import `postgres` and, where needed, `lib/server/password.mjs`.

`package.json` scripts to add:

| Script | Command | Purpose |
| --- | --- | --- |
| `db:migrate` | `node --env-file-if-exists=.env.local scripts/db-migrate.mjs` | Apply pending migrations |
| `db:status` | `node --env-file-if-exists=.env.local scripts/db-migrate.mjs --status` | List applied and pending |
| `admin:create` | `node --env-file-if-exists=.env.local scripts/admin-create.mjs` | Create the first owner, or another owner |
| `admin:reset` | `node --env-file-if-exists=.env.local scripts/admin-create.mjs --reset` | Reset a password from the terminal (owner locked out) |
| `storage:audit` | `node --env-file-if-exists=.env.local scripts/storage-audit.mjs` | List bucket objects with no `resumes` row and rows with no object. Dry run; `--delete-orphans` removes orphan objects. |

### 8.1 Migration runner (`scripts/db-migrate.mjs`)

- Table `schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`, created if missing.
- Reads `db/migrations/*.sql` in filename order. Each pending file runs in its own transaction together with its `schema_migrations` insert.
- Takes `pg_advisory_lock` for the run so two runs cannot overlap.
- Prints the database host and name (never the password) and the pending list, then asks "Apply? (y/N)" unless `--yes` is passed.
- Migrations are forward-only. A fix is a new file. Never edit an applied file.

### 8.2 When migrations run

- Locally, by the builder or owner, against Railway through the public URL: first `dev` (with `.env.local`), then production with the production URL supplied for that one command only (for example a temporary `.env.production.local`, deleted afterwards, or `railway run` if the CLI is installed).
- Always before pushing code that needs the new schema.
- Never in `next build`, never in a Vercel build step, never at app start.

### 8.3 Owner bootstrap (`scripts/admin-create.mjs`)

The owner runs this in their own terminal. The builder (Claude) must not run it, must not pipe a password into it, and must not ask for the password in chat.

Flow:

1. Prints the target database host and asks for confirmation.
2. Prompts for name and email.
3. Prompts for the password twice with echo off (raw-mode stdin; refuse to run when stdin is not a TTY, so the password cannot be piped or logged).
4. Enforces the password rules in section 17.3.
5. Inserts into `admins` with role `owner`. If the email already exists, stops and tells the user to use `admin:reset`.
6. `--reset`: asks for an existing admin's email and a new password, updates the hash and deletes that admin's sessions.
7. Writes an `admin_audit_log` row (`admin.create_cli` or `admin.reset_cli`).

What to tell the owner (put this in the README too):

```
1. Open a terminal in the project folder.
2. Make sure .env.production.local (or .env.local) has the production DATABASE_URL.
3. Run: npm run admin:create
4. Type your name, email and a password of 12+ characters. Nothing is shown while you type the password.
5. Sign in at https://www.bodhinoxconnect.in/bodhidesk/login
```

---

## 9. File and folder layout

New and changed files. `(group)` folders are route groups and do not appear in URLs.

```
app/
  layout.tsx                               CHANGE: wrap Header/Footer in <SiteChrome>
  robots.ts                                CHANGE: disallow /bodhidesk and /api/
  sitemap.ts                               CHANGE: async, append open jobs, revalidate
  careers/
    page.tsx                               list page (ISR)
    opengraph-image.tsx                    same pattern as app/pricing/opengraph-image.tsx
    [slug]/
      page.tsx                             job detail + apply (ISR, on demand)
  api/careers/apply/route.ts               POST multipart
  privacy/page.tsx                         CHANGE: job applicant section (section 19)
  bodhidesk/
    layout.tsx                             noindex metadata, "not configured" guard
    (auth)/
      login/page.tsx
      set-password/page.tsx
    (panel)/
      layout.tsx                           requireAdmin() + AdminShell
      page.tsx                             dashboard
      jobs/page.tsx
      jobs/new/page.tsx
      jobs/[id]/page.tsx                   job overview + its applications
      jobs/[id]/edit/page.tsx
      applications/page.tsx
      applications/[id]/page.tsx           candidate detail
      qualified/page.tsx
      admins/page.tsx                      owner only
      audit/page.tsx                       owner only
      account/page.tsx
    files/
      resumes/[id]/route.ts                GET -> 302 presigned URL
      jobs/[id]/resumes.zip/route.ts       GET -> streamed ZIP

components/
  layout/SiteChrome.tsx                    client: hides marketing header/footer under /bodhidesk
  ui/Badge.tsx                             CHANGE: add tone "destructive"
  ui/form/                                 Field, TextInput, Textarea, Select, Checkbox, ErrorSummary
                                           (extracted from ContactForm's markup; ContactForm may keep its own)
  careers/
    JobsExplorer.tsx                       client: filters + list
    JobCard.tsx
    JobFacts.tsx                           key facts list (type, mode, location, pay, deadline)
    JobBody.tsx                            renders light text + list sections
    ApplyCard.tsx                          sticky side card
    ApplyForm.tsx                          client
    ClosedNotice.tsx
  admin/
    AdminShell.tsx                         sidebar + top bar
    AdminNav.tsx                           client (active link)
    PageHeader.tsx, DataTable.tsx, Pagination.tsx, FilterBar.tsx, EmptyState.tsx,
    StatCard.tsx, ConfirmDialog.tsx (native <dialog>), CopyField.tsx, FormMessage.tsx
    StatusBadge.tsx, JobStatusBadge.tsx
    JobForm.tsx                            client, used by new and edit
    StatusMenu.tsx, ScheduleInterviewForm.tsx, InterviewList.tsx,
    NoteForm.tsx, NoteList.tsx, Timeline.tsx, ResumeActions.tsx
    LoginForm.tsx, SetPasswordForm.tsx, ChangePasswordForm.tsx, AdminInviteForm.tsx

content/
  careers.ts                               departments, labels, option lists, status metadata, copy
  nav.ts                                   CHANGE: /careers route, footer link, resources menu
  seo.ts                                   CHANGE: PAGE_DATES['/careers'], bump '/privacy'

lib/
  seo.ts                                   CHANGE: add jobPostingJsonLd()
  careers/
    schemas.ts                             zod: job form, application form (shared client/server)
    richtext.ts                            light text -> React nodes and -> escaped HTML
    format.ts                              pay, experience, dates (IST), location strings
    transitions.ts                         allowed status transitions
    filetype.ts                            magic-byte detection, filename sanitiser
  server/
    env.ts
    db.ts                                  postgres.js singleton
    password.mjs                           scrypt hash/verify (JSDoc typed; used by app and scripts)
    crypto.ts                              random tokens, sha256, HMAC ip hash
    request.ts                             client IP, user agent, origin check
    rate-limit.ts
    auth.ts                                sessions, getAdmin(), requireAdmin(), requireOwner()
    audit.ts
    storage.ts                             S3 client, put/head/delete/presign/stream
    jobs.ts                                public + admin job queries and mutations
    applications.ts                        submit, list, detail, status, notes, interviews, delete
    admins.ts
  actions/                                 "use server" files, thin wrappers over lib/server
    auth.ts, jobs.ts, applications.ts, admins.ts, account.ts

db/migrations/0001_init.sql
scripts/db-migrate.mjs, admin-create.mjs, storage-audit.mjs
vercel.json
next.config.ts                             CHANGE: headers for /bodhidesk and /api
.env.example                               CHANGE
README.md                                  CHANGE: setup, scripts, owner bootstrap
```

Module rules:

- Every file under `lib/server/` except `password.mjs` starts with `import "server-only"`.
- `lib/server/db.ts`: `postgres(DATABASE_URL, { max: 3, idle_timeout: 20, connect_timeout: 10, ssl: "require" unless host is localhost })`, cached on `globalThis` so dev hot reload does not leak connections. Created lazily on first query, never at import time (the build must not connect).
- Data functions return plain DTOs with only the fields the caller needs. Never pass `password_hash`, `token_hash`, `ip_hash` or `object_key` to a Client Component.
- Functions in `lib/server/jobs.ts`, `applications.ts`, `admins.ts` that are admin-only take the `admin` object returned by `requireAdmin()` as their first parameter, so they cannot be called without one.

### 9.1 Why `SiteChrome` and not a route-group move

The root layout renders the marketing `Header` and `Footer` for every route. The admin panel must not show them. `SiteChrome` is a small client component used in `app/layout.tsx` as `<SiteChrome header={<Header />} footer={<Footer />}>{children}</SiteChrome>`; it reads `usePathname()` and renders only `children` when the path starts with `/bodhidesk`. This avoids moving about forty route folders into a `(site)` group and reworking `not-found.tsx`. The skip link and `<main>` stay in the root layout.

---

## 10. Route map

### 10.1 Public

| Route | Type | Notes |
| --- | --- | --- |
| `/careers` | Page, ISR 300 s | In `routes` and `PAGE_DATES`. |
| `/careers/[slug]` | Page, ISR 300 s, on demand | `generateStaticParams` returns `[]`. Open: full ad + form + JobPosting JSON-LD. Closed or past deadline: notice, noindex. Draft/unknown: `notFound()`. |
| `/careers/opengraph-image` | OG image | Title "Careers at Bodhinox Connect". Job pages reuse it through `openGraph.images`. |
| `POST /api/careers/apply` | Route handler | `multipart/form-data`. Section 13. |

### 10.2 Admin pages (all dynamic, all call `requireAdmin()` unless noted)

| Route | Access | Purpose |
| --- | --- | --- |
| `/bodhidesk/login` | Public | Sign in. Redirects to `/bodhidesk` if already signed in. |
| `/bodhidesk/set-password?token=...` | Public, token | Set first password (invite) or new password (reset). |
| `/bodhidesk` | owner, hr | Dashboard: open jobs, new applications (7 days), status counts, upcoming interviews, recent applications, retention notice. |
| `/bodhidesk/jobs` | owner, hr | Jobs table. Filter by status, search by title or job code. |
| `/bodhidesk/jobs/new` | owner, hr | Create (saved as draft). |
| `/bodhidesk/jobs/[id]` | owner, hr | Job summary, status actions, this job's applications with status tabs, "Download all resumes (ZIP)". |
| `/bodhidesk/jobs/[id]/edit` | owner, hr | Edit all fields. |
| `/bodhidesk/applications` | owner, hr | All applications. Filters: job, status, date range, search. |
| `/bodhidesk/applications/[id]` | owner, hr | Candidate detail: info, resume, status, interviews, notes, timeline. |
| `/bodhidesk/qualified` | owner, hr | Everyone with status `qualified`; toggle to include `hired`. |
| `/bodhidesk/admins` | owner | List, add, deactivate, reset link, change role. |
| `/bodhidesk/audit` | owner | Audit log, newest first, filter by action and admin. |
| `/bodhidesk/account` | owner, hr | Change own password, list and revoke own sessions. |

Admin ids in URLs are the row UUIDs. Lists paginate at 25 rows through `?page=`. Filters live in the query string and are parsed with zod (invalid values fall back to defaults).

### 10.3 Admin file routes

| Route | Behaviour |
| --- | --- |
| `GET /bodhidesk/files/resumes/[id]?mode=download\|open` | `requireAdmin()`, look up the resume row, write audit `resume.download` or `resume.open`, return `302` to a presigned GET URL valid 60 s. `download`: `Content-Disposition: attachment` with a safe filename. `open`: only for PDFs, `inline` with `application/pdf`; other types are forced to download. Response has `Cache-Control: no-store`. |
| `GET /bodhidesk/files/jobs/[id]/resumes.zip?status=&part=` | `requireAdmin()`, audit `resume.zip`, stream a ZIP. Section 14.4. `export const maxDuration = 300`. |

### 10.4 Server actions

Each action: `requireAdmin()` (or `requireOwner()`), zod-parse input, call `lib/server`, write audit, `revalidatePath` where listed, return `{ ok: true } | { ok: false, message, fieldErrors? }` for `useActionState`. Never throw validation errors to the client.

| File | Action | Role | Revalidates |
| --- | --- | --- | --- |
| `auth.ts` | `login` | public | |
| | `logout` | any | |
| | `setPasswordWithToken` | public, token | |
| `account.ts` | `changePassword` | any | |
| | `revokeSession`, `revokeOtherSessions` | any | |
| `jobs.ts` | `createJob`, `updateJob` | owner, hr | public paths if job is not a draft |
| | `publishJob`, `closeJob`, `reopenJob` | owner, hr | public paths |
| | `duplicateJob` (new draft, new code) | owner, hr | |
| | `deleteJob` | owner; hr only when the job has 0 applications | public paths |
| `applications.ts` | `changeStatus` | owner, hr | |
| | `scheduleInterview`, `updateInterview`, `setInterviewOutcome`, `cancelInterview` | owner, hr | |
| | `addNote`, `editNote` (own), `deleteNote` (own, or owner) | owner, hr | |
| | `deleteResume` | owner, hr | |
| | `deleteApplication`, `bulkDeleteApplications` | owner, hr | |
| `admins.ts` | `createAdmin`, `createResetLink`, `setAdminActive`, `setAdminRole`, `deleteAdmin` | owner | |

"Public paths" means: `revalidatePath("/careers")`, `revalidatePath("/careers/[slug]", "page")`, `revalidatePath("/sitemap.xml")`.

---

## 11. Rendering, caching and SEO

### 11.1 Public pages

- `app/careers/page.tsx` and `app/careers/[slug]/page.tsx` export `revalidate = 300`. They must not call `cookies()`, `headers()` or read `searchParams` on the server.
- `[slug]/page.tsx` exports `generateStaticParams` returning `[]` and leaves `dynamicParams` at its default, so job pages are generated on first visit and then cached.
- Loader error policy in `lib/server/jobs.ts` (`getOpenJobs()`, `getPublicJobBySlug()`):
  - `!isDbConfigured()`: return `[]` / `null`.
  - Query throws during `next build` (`process.env.NEXT_PHASE === "phase-production-build"`): log and return `[]` / `null`, so a database outage cannot fail a deploy. The 300 s revalidate heals it.
  - Query throws at runtime: rethrow. ISR then keeps serving the last good page.
- The deadline rule is applied in SQL at render time and again in the apply handler, so a stale cached page can never accept a late application.
- Show absolute dates ("Posted 8 Dec 2026"), never "3 days ago" (it would go stale in the cache).

### 11.2 Admin pages

- Dynamic because they read the session cookie. In addition `next.config.ts` adds, for `/bodhidesk/:path*`:
  `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow, noarchive`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
  Put this entry after the existing `/:path*` entry; when two entries set the same header, the later one wins.
- For `/api/:path*`: `X-Robots-Tag: noindex` and `Cache-Control: no-store`.
- `app/bodhidesk/layout.tsx` exports `metadata` with `robots: { index: false, follow: false }` and a title template `%s | Bodhidesk`.

### 11.3 robots, sitemap, nav

- `app/robots.ts`: `rules: [{ userAgent: "*", allow: "/", disallow: ["/bodhidesk", "/api/"] }]`.
- `content/nav.ts`:
  - `routes`: add `{ path: "/careers", label: "Careers", section: "Company", changeFrequency: "weekly", priority: 0.6 }`.
  - `footerNav` Resources column: add `{ label: "Careers", href: "/careers" }` after About.
  - `resourcesNav`: add `{ label: "Careers", href: "/careers", description: "Open roles at Bodhinox Connect" }` after About.
- `content/seo.ts`: add `"/careers": "<ship date>"`. Bump `"/privacy"` to the ship date (its text changes).
- `app/sitemap.ts`: make it `async`, add `export const revalidate = 3600`. After the static routes, append one entry per accepting job: `url = absoluteUrl("/careers/" + slug)`, `lastModified = updated_at`, `changeFrequency: "weekly"`, `priority: 0.6`, same alternates. Wrap the job query in `try/catch` and return static routes only on failure or when the DB is not configured. Job URLs do not go into `routes` or `PAGE_DATES`.
- `/bodhidesk` never appears in `routes`, the sitemap, the footer or any public link.

### 11.4 Metadata for job pages

`generateMetadata` in `[slug]/page.tsx` uses `pageMetadata()`:

- `title`: `"<Job title> (<work mode or city>)"`, cut so the full title with suffix stays within 60 characters.
- `description`: the job `summary`, cut at a word boundary to 160 characters.
- `path`: `/careers/<slug>`.
- `noIndex: true` when the job is closed or past its deadline.
- Add `openGraph.images` and `twitter.images` pointing at `ogImageUrl("/careers")`.

### 11.5 JobPosting JSON-LD (Google for Jobs)

Add `jobPostingJsonLd(job)` to `lib/seo.ts` and render it with the existing `<JsonLd>` only when the job is accepting applications. Never render it on the list page or on a closed job.

| Property | Value |
| --- | --- |
| `@context`, `@type` | `https://schema.org`, `JobPosting` |
| `title` | Job title only (no location, pay or "urgent"). |
| `description` | HTML string built by `richtext.ts`: summary, description, then `<h3>` + `<ul>` for Responsibilities, Requirements, Nice to have, Skills, Benefits. All text HTML-escaped. |
| `identifier` | `{ "@type": "PropertyValue", name: site.name, value: job_code }` |
| `datePosted` | `posted_at` as an ISO 8601 date-time with `+05:30`. |
| `validThrough` | Only when a deadline is set: `<deadline>T23:59:59+05:30`. |
| `employmentType` | `full_time`→`FULL_TIME`, `part_time`→`PART_TIME`, `contract`→`CONTRACTOR`, `internship`→`INTERN`. |
| `hiringOrganization` | `{ "@type": "Organization", "@id": ORG_ID, name: site.name, sameAs: site.url, logo: absoluteUrl("/logo.png") }` |
| `jobLocation` | Onsite and hybrid: one `Place` per location, each with `PostalAddress` (`addressLocality`, `addressRegion`, `addressCountry`). Remote: omit. |
| `jobLocationType` | `"TELECOMMUTE"` only when `work_mode = 'remote'`. Not for hybrid. |
| `applicantLocationRequirements` | Remote only: one `{ "@type": "Country", name: <country name> }` per `remote_countries` entry. Required by Google for remote jobs. |
| `baseSalary` | Only when `comp_visible` and at least `comp_min` is set: `{ "@type": "MonetaryAmount", currency, value: { "@type": "QuantitativeValue", minValue, maxValue, unitText } }`, `unitText` = `HOUR` / `MONTH` / `YEAR`. If only one number is set use `value` instead of min/max. Omit for unpaid internships. |
| `experienceRequirements` | When `experience_min_years > 0`: `{ "@type": "OccupationalExperienceRequirements", monthsOfExperience: min * 12 }`. |
| `educationRequirements` | When `education_level` is set: `{ "@type": "EducationalOccupationalCredential", credentialCategory }` with `high_school`→`high school`, `diploma`→`associate degree`, `bachelors`→`bachelor degree`, `masters`→`postgraduate degree`, `certificate`→`professional certificate`. |
| `totalJobOpenings` | `openings` |
| `directApply` | `true` |
| `url` | Canonical job URL. |

Validate two real job pages with Google's Rich Results Test before calling the SEO work done.

---

## 12. Public careers experience

### 12.1 `/careers`

Structure (server component, same shell as `app/contact/page.tsx`: `Container`, `Breadcrumbs`, `Eyebrow`, `text-hero` H1, `text-lead` intro):

1. Hero: eyebrow "Careers", H1, one short paragraph, count of open roles.
2. `JobsExplorer` (client) with the full list of open jobs passed as props.
3. A short "How we hire" strip (three or four steps) using `SectionHeading`. Copy must be approved by the owner; do not invent perks, team size or office facts (open question 3).
4. Closing line: "Don't see your role? Write to {site.email}."

`JobsExplorer`:

- Filters: search box (title, skills), Department, Employment type, Work mode, Location. Options are built from the jobs present, so no empty options.
- Filtering is client-side over the props. The state is mirrored to the URL query with `history.replaceState` and read back in an effect on mount. Do not use `useSearchParams` (it would force a Suspense boundary and client rendering for the list).
- A live result count in an `aria-live="polite"` region. "Clear filters" button when any filter is set.
- Without JavaScript the full list still renders (it is server HTML).
- Empty states: no jobs at all ("No open roles right now", with the email line); no matches ("No roles match these filters", with Clear filters).

`JobCard` (a `rounded-card border border-border bg-card` link block): title, department, badges for employment type and work mode, location text, experience range, pay if visible, deadline if set, job code in `text-micro text-muted-foreground`.

### 12.2 `/careers/[slug]`, open job

Two columns on `lg` (`grid lg:grid-cols-[minmax(0,1fr)_340px]`), single column below.

- Top: `Breadcrumbs` (Careers, job title), H1 title, a row of badges (department, type, work mode), job code and "Posted <date>".
- Main column (`JobBody`), in this order, each section rendered only when it has content:
  About the role (description), What you will do (responsibilities), What we are looking for (requirements), Nice to have, Skills (as `Badge tone="outline"` chips), Education, What we offer (benefits), Hiring process (ordered list), then the Apply section with `id="apply"`.
- Side column: `ApplyCard`, `lg:sticky lg:top-24`. Contains `JobFacts` (employment type, internship paid/unpaid and duration, work mode, locations, experience, pay or "Not disclosed" when hidden, openings, start date, work schedule, deadline) and a primary pill `Button` "Apply now" linking to `#apply`.
- On small screens `JobFacts` sits under the header and a fixed bottom bar with "Apply now" appears until the form is in view.

Pay display (`lib/careers/format.ts`): Indian number grouping, for example "₹6,00,000 to ₹9,00,000 a year", "₹15,000 a month (stipend)", "Unpaid internship". When `comp_visible` is false show nothing about amounts.

### 12.3 `/careers/[slug]`, closed or past deadline

`ClosedNotice` replaces the apply section and the side card button: "This role is no longer accepting applications." with a link to `/careers`. The description stays readable. No JSON-LD, `noindex`.

### 12.4 Light text format

Used for `description` only (list fields are arrays, one item per line in the admin form).

- Blank line separates paragraphs.
- Consecutive lines starting with `- ` form a bullet list.
- Nothing else is interpreted: no HTML, no Markdown links, no headings.
- `richtext.ts` exports `toReact(text)` (returns elements, text nodes only) and `toHtml(text)` (escapes `& < > " '` first, then wraps in `<p>`, `<ul>`, `<li>`) for JSON-LD.

---

## 13. Apply flow

### 13.1 Form (`ApplyForm`, client)

Follow `components/company/ContactForm.tsx` for behaviour: `noValidate`, error summary that takes focus, per-field `aria-invalid` and `aria-describedby`, errors re-validated on change after the first submit, hidden honeypot.

Fields, in order (rules in section 17.2):

1. Full name*
2. Email*
3. Phone* (hint: include country code)
4. Current city / location*
5. Current role (optional)
6. Current company (optional)
7. Total experience in years* (number, step 0.5)
8. Notice period* (select). Label becomes "When can you start?" for internships.
9. Expected salary (optional, free text). Label becomes "Expected stipend" for internships.
10. LinkedIn URL (optional)
11. Portfolio / GitHub URL (optional)
12. Resume* (file input, `accept=".pdf,.doc,.docx"`; shows chosen file name and size; "PDF, DOC or DOCX, up to 3 MB")
13. Cover note (optional, textarea, 2,000 characters, live counter)
14. Consent checkbox*: "I agree that Bodhinox Connect may store and use these details and my resume to assess my application, as described in the privacy policy." (link to `/privacy#job-applicants`)
15. Honeypot: an off-screen text input named `website`, `tabIndex={-1}`, `autoComplete="off"`, `aria-hidden`.

States:

| State | UI |
| --- | --- |
| Idle | Form. |
| Client validation failed | Error summary focused; nothing sent. File too big or wrong extension is caught here. |
| Sending | Submit button disabled, label "Sending application…", fields read-only. Use `XMLHttpRequest` or `fetch`; a progress bar is optional. |
| Success | Form replaced by a `role="status"` panel, focused: "Application received", the reference code (`BXA-2026-00042`), the job title, and "We will contact you at <email> if there is a match." |
| Field errors from server (422) | Same summary and inline errors as client validation. |
| Already applied (409) | "You have already applied for this role with this email address." |
| Job closed (410) | "This role has just closed." with a link to `/careers`. |
| Rate limited (429) | "Too many applications from this network. Please try again later." |
| Too large (413) | "The resume is larger than 3 MB." |
| Unavailable / network (503, fetch error) | "We could not send your application. Please try again, or email it to {site.email}." Keep all entered values. |

### 13.2 `POST /api/careers/apply`

Request: `multipart/form-data` with the text fields, `jobId`, `website` (honeypot), `elapsedMs`, and `resume` (file).

Steps, in this order; stop at the first failure:

1. `isDbConfigured() && isStorageConfigured()` else 503.
2. Method and content type check. Origin check (section 18.2) else 403.
3. `Content-Length` header present and at most 3.6 MB, else 413. (Checked before reading the body.)
4. `await request.formData()`.
5. Honeypot filled, or `elapsedMs` under 3000: return 200 with a fake success and a random-looking reference, store nothing. Do not reveal detection.
6. Zod-parse the text fields. Failure: 422 `{ error: "validation", fieldErrors }`.
7. Rate limits (section 18.4). Failure: 429.
8. Load the job by `jobId`; must be accepting applications, else 410.
9. Duplicate check on `(job_id, email)`: 409.
10. File checks: is a `File`, size 1 KB to 3 MB, extension in the allow-list, magic bytes match the extension family (section 17.2). Failure: 422 on field `resume`.
11. Generate `applicationId = crypto.randomUUID()`. Object key `resumes/<job_code>/<applicationId>.<ext>`. Compute SHA-256.
12. `PutObject` with the detected `ContentType` and `ContentDisposition: attachment`.
13. One transaction: insert `applications` (with `ref_code`), `resumes`, and an `application_events` row of type `applied`. Record rate-limit hits.
14. If step 13 fails: best-effort `DeleteObject` of the key from step 12, then 409 if it was the unique constraint (a race), else 500.
15. 201 `{ ok: true, refCode }`.

Response rules: JSON only, `Cache-Control: no-store`, never echo submitted values, never include stack traces. Log failures server-side with the reference or a request id, without the candidate's personal data.

Route config: `export const maxDuration = 30`. Node.js runtime (default).

---

## 14. Storage (resumes)

### 14.1 Client

`lib/server/storage.ts` creates one lazy `S3Client`:

- `endpoint: S3_ENDPOINT`, `region: S3_REGION`, credentials from env, `forcePathStyle: S3_FORCE_PATH_STYLE === "true"`.
- `requestChecksumCalculation: "WHEN_REQUIRED"` and `responseChecksumValidation: "WHEN_REQUIRED"`. Recent AWS SDK v3 releases add checksum headers by default that some S3-compatible stores reject.

Exports: `putResume(key, bytes, contentType)`, `headObject(key)`, `deleteObject(key)`, `deleteObjects(keys[])` (batches of 1000), `presignGet(key, { filename, inline, expiresIn: 60 })`, `getObjectStream(key)`, `listKeys(prefix)`.

### 14.2 Keys and names

- Key: `resumes/<job_code>/<application uuid>.<pdf|doc|docx>`. No user-supplied text.
- `original_name` is stored only after sanitising (section 17.2) and is used for display.
- Download filename: `<ref_code>_<Full-Name>.<ext>` where the name part is reduced to `[A-Za-z0-9-]`. Sent as `ResponseContentDisposition` on the presigned URL, with both `filename=` and RFC 5987 `filename*=`.

### 14.3 Open and download

Described in 10.3. Presigned URLs are created only after `requireAdmin()` passes, live 60 seconds, and are never stored, logged or rendered into HTML (the link in the page is the `/bodhidesk/files/...` route, not the bucket URL). An opened PDF is served from the bucket's own origin, so nothing in a resume can run in the site's origin.

### 14.4 ZIP of a job's resumes

`GET /bodhidesk/files/jobs/[id]/resumes.zip`:

- Optional `status` filter (one status) so the admin can download, say, only shortlisted candidates. Default: all applications that still have a resume.
- At most 100 files per archive. With more, the job page shows "Part 1 of N" links (`?part=2`). Order by `created_at`.
- Built with `client-zip`'s `downloadZip()` from an async generator that fetches one object at a time with `getObjectStream` and yields `{ name, input, lastModified, size }`. Files are streamed, never buffered together.
- Entry names: `<ref_code>_<Full-Name>.<ext>`. Also add `candidates.csv` as the first entry (ref code, name, email, phone, status, applied date, experience, notice period, file name). Prefix any cell starting with `=`, `+`, `-` or `@` with `'` to prevent spreadsheet formula injection, and quote all cells.
- An object missing from the bucket is skipped and listed in a `MISSING.txt` entry; it does not fail the archive.
- Headers: `Content-Type: application/zip`, `Content-Disposition: attachment; filename="<job_code>_resumes_<YYYY-MM-DD>[_partN].zip"`, `Cache-Control: no-store`.
- The link is a plain `<a href>` (a GET), so the browser saves it to the admin's computer.

### 14.5 Deletion (bucket first, then database)

| Action | Order of operations |
| --- | --- |
| Delete resume | `DeleteObject(key)`. On success delete the `resumes` row, add event `resume_deleted`, audit `resume.delete`. On S3 error: change nothing, show "Could not delete the file from storage. Try again." |
| Delete application | Delete its resume object (if any) as above, then delete the `applications` row (cascades to resume row, events, notes, interviews). Audit `application.delete` with `ref_code` and `job_code` only. |
| Bulk delete applications | Same, per application; report how many succeeded and failed. |
| Delete job | `deleteObjects` for all its applications' keys, then `ListObjectsV2` on `resumes/<job_code>/` and delete anything left, then delete the `jobs` row (cascades). Requires typing the job code in a confirm dialog. Audit `job.delete` with the number of applications removed. |

`DeleteObject` succeeds for a key that is already gone, so retries are safe. All delete UIs say plainly that the action cannot be undone. `npm run storage:audit` is the backstop for orphans.

---

## 15. Authentication and sessions

### 15.1 Passwords (`lib/server/password.mjs`)

- `crypto.scrypt` with `N = 2^17`, `r = 8`, `p = 1`, 32-byte key, 16-byte random salt, `maxmem` raised to 256 MB (required for this N).
- Stored format: `scrypt$131072$8$1$<salt b64>$<hash b64>`. Parameters are read back from the string on verify, so they can be raised later; if a verified hash used weaker parameters than current, rehash on that login.
- Compare with `crypto.timingSafeEqual`.
- Exports `hashPassword(plain)`, `verifyPassword(plain, stored)`, `DUMMY_HASH` (used to spend the same time when the email is unknown).

### 15.2 Session cookie

| Property | Value |
| --- | --- |
| Name | `__Host-bxd` in production, `bxd` in development (the `__Host-` prefix needs HTTPS) |
| Value | 32 random bytes, base64url. The database stores only its SHA-256. |
| Flags | `httpOnly`, `secure` (production), `sameSite: "lax"`, `path: "/"`, no `domain` |
| Cookie lifetime | 7 days (`maxAge`) |
| Absolute expiry | `sessions.expires_at = created_at + 7 days` |
| Idle expiry | Invalid when `last_seen_at` is older than 8 hours |
| Sliding update | `last_seen_at` is updated at most once every 5 minutes (a plain `UPDATE`, allowed during render; the cookie itself is not rewritten) |

### 15.3 `lib/server/auth.ts`

- `getAdmin()`: wrapped in React `cache()`. Reads the cookie, hashes it, joins `sessions` and `admins`, checks both expiries and `is_active`. Returns `{ id, email, name, role, sessionId }` or `null`.
- `requireAdmin()`: `getAdmin()` or `redirect("/bodhidesk/login")`.
- `requireOwner()`: `requireAdmin()`, then `notFound()` when the role is not `owner` (do not reveal that the page exists).
- Route handlers use a variant that returns a 401/404 `Response` instead of redirecting.
- `createSession(adminId)`, `destroySession(sessionId)`, `destroyAllSessions(adminId, exceptSessionId?)`.
- Called at the top of: `(panel)/layout.tsx`, every page under `(panel)`, every server action, every file route handler. The layout check is for the shell only and is never the sole guard (layouts do not re-run on every navigation).

### 15.4 Login action

1. Zod: email and password present.
2. Rate limit check (section 18.4). When limited, return the generic limit message without checking the password.
3. Look up the admin by email. Always run `verifyPassword` (against `DUMMY_HASH` when there is no such admin or no password yet).
4. Failure, or `is_active = false`: record `login_fail_email` and `login_fail_ip` hits, audit `login.fail` (email in `detail`, no password), return "Email or password is incorrect." Same message for every failure cause.
5. Success: delete that admin's expired sessions, create a session, set the cookie, set `last_login_at`, audit `login`, `redirect("/bodhidesk")`.
6. No `next=` redirect parameter (avoids open redirects).

Logout: a `<form action={logout}>` button; deletes the session row and the cookie, redirects to the login page.

### 15.5 Adding admins and resetting passwords

- Owner fills name, email, role on `/bodhidesk/admins`. `createAdmin` inserts the admin with `password_hash = NULL` and an `invite` token (32 random bytes, stored hashed, 48 h). The page then shows the link `https://<host>/bodhidesk/set-password?token=<raw>` once, in a `CopyField`, with the note "Send this link to <name> yourself. It works once and expires in 48 hours."
- `createResetLink` does the same with purpose `reset` for an existing admin, and invalidates earlier unused tokens for that admin.
- `/bodhidesk/set-password`: validates the token on load (unknown, used or expired shows one generic "This link is not valid any more" message). `setPasswordWithToken` re-validates, sets the hash and `password_changed_at`, marks the token used, deletes all of that admin's sessions, and redirects to login with a success message. Rate limited by IP (`setpw_ip`).
- `changePassword` (account page): requires the current password, sets the new one, deletes all other sessions.
- Guards in `admins.ts`: an owner cannot deactivate, demote or delete themselves; the last active owner cannot be deactivated, demoted or deleted. Deactivating an admin deletes their sessions at once.
- Owner locked out: `npm run admin:reset` from the terminal.

---

## 16. Admin panel

### 16.1 Shell

`AdminShell` (rendered by `(panel)/layout.tsx`, full viewport height; marketing header and footer are hidden by `SiteChrome`):

- Left sidebar, 240 px, `bg-sidebar border-r border-border`. Logo plus the word "Bodhidesk". Links with lucide icons: Dashboard, Jobs, Applications, Qualified, then for owners Admins and Audit log. Active link: `bg-sidebar-accent text-foreground font-medium`. A count badge on Applications for `new`.
- Top bar: page title on the left; on the right `ThemeToggle` (reuse), the admin's name and role, a menu with Account and Sign out.
- Below `lg` the sidebar becomes a drawer opened by a menu button.
- Content area `bg-background`, pages in a `max-w-6xl` column, cards `bg-card border border-border rounded-card`.

### 16.2 Jobs

List columns: Job ID, Title (links to the job page), Department, Type, Status badge, Applications (total, and new in brackets), Posted, Deadline, row actions (Edit, View public page, Duplicate, Close/Reopen).

`JobForm` (one long form in titled cards; sticky footer with "Save draft" and "Save and publish" on a draft, "Save changes" otherwise):

| Card | Fields |
| --- | --- |
| Basics | Title, Slug (auto-filled from the title until edited; read-only after first publish), Department, Employment type, Openings |
| Internship / contract | Paid or unpaid (internship only), Duration value + unit (required for internship, optional for contract; hidden for other types) |
| Location | Work mode; Locations repeater (city, state/region, country; at least one unless remote); Remote countries (remote only, default India) |
| Experience and education | Min years, Max years, Education text, Education level |
| Pay | Min, Max, Currency (default INR), Period, "Show pay on the public page" checkbox, Pay note. Label reads "Stipend" for internships. Hidden and cleared for unpaid internships. |
| The role | Summary (with counter), Description (light text, with a short format hint), Responsibilities, Requirements, Nice to have, Skills, Benefits, Hiring process (textareas, one item per line) |
| Dates | Application deadline, Start date, Work schedule |

Job code is assigned on first save and shown read-only. Status changes are separate buttons on the job page, not form fields:

| From | Action | Effect |
| --- | --- | --- |
| draft | Publish | Full validation (section 17.1 "to publish"), `status = open`, `posted_at = now()` if null. |
| open | Close | `status = closed`, `closed_at = now()`. Existing applications are kept. |
| closed | Reopen | `status = open`, `closed_at = NULL`. `posted_at` unchanged. Refuse if the deadline is in the past (ask to change it first). |
| any | Delete | Owner (or hr when there are no applications). Typed confirmation. Section 14.5. |

A job cannot go back to `draft` once published.

### 16.3 Applications

List (`/bodhidesk/applications`, and the same table scoped to one job on the job page):

- Columns: Candidate (name, email under it), Job (title, job code), Status badge, Experience, Notice period, Applied, Resume (download icon), open link.
- Filters: Job (select), Status (multi), Applied from/to, Search (`ILIKE` on name, email, phone, ref code). Sort: newest (default), oldest, name.
- Status tabs with counts above the table on the job page.
- Row checkboxes for bulk delete (confirm dialog with the count).

Candidate detail (`/bodhidesk/applications/[id]`), two columns:

- Left: header (name, ref code, job link, status badge, applied date); Contact and profile card (all submitted fields; links open with `rel="noopener noreferrer nofollow"` and `target="_blank"`; cover note rendered as plain text with preserved line breaks); Resume card (file name, type, size, uploaded date, Open (PDF only), Download, Delete resume; after deletion "Resume deleted on <date>"); Interviews card; Notes card.
- Right: Status card (`StatusMenu` showing only allowed next statuses, optional reason field, required for Rejected and for reopening); Timeline card (events newest first: who, what, when in IST); Danger zone (Delete application).

### 16.4 Status model

| Status | Meaning | Badge tone |
| --- | --- | --- |
| `new` | Just applied, not reviewed | primary |
| `shortlisted` | Reviewed, worth interviewing | warning |
| `interview_scheduled` | At least one interview is planned or in progress | primary, with calendar icon |
| `qualified` | Passed the interviews | success |
| `hired` | Offer accepted | success, with check icon |
| `on_hold` | Paused, may return | neutral |
| `withdrawn` | Candidate pulled out | outline |
| `rejected` | Not moving forward | destructive (new tone) |

Allowed transitions (`lib/careers/transitions.ts`, enforced in `changeStatus` on the server):

| From | To |
| --- | --- |
| new | shortlisted, interview_scheduled, on_hold, rejected, withdrawn |
| shortlisted | interview_scheduled, on_hold, rejected, withdrawn |
| interview_scheduled | qualified, on_hold, rejected, withdrawn |
| qualified | hired, interview_scheduled, on_hold, rejected, withdrawn |
| on_hold | shortlisted, interview_scheduled, rejected, withdrawn |
| rejected | shortlisted (reason required) |
| withdrawn | shortlisted (reason required) |
| hired | qualified (owner only, reason required) |

`changeStatus` runs `UPDATE applications SET status = $new, status_changed_at = now() WHERE id = $id AND status = $expected`; zero rows updated means someone else changed it, so return "This candidate was updated by someone else. Reload." It writes an `application_events` row (`status_changed`, from, to, reason in `detail`) in the same transaction.

### 16.5 Interviews

- `ScheduleInterviewForm`: date and time (entered and shown in IST; convert to UTC on the server), duration, mode (video, phone, in person), meeting link (required for video, must be `https://`), location (required for in person), interviewer name(s), notes.
- Scheduling inserts an `interviews` row with the next `round_no`, adds an `interview_scheduled` event, and moves the application to `interview_scheduled` when the current status allows that transition (otherwise the action is refused with a message).
- Each round shows its details and an outcome control: Passed, Failed, No show, Cancelled.
  - Passed: asks "Mark candidate as Qualified, or schedule another round?" (two buttons; no automatic change).
  - Failed: offers "Move to Rejected".
- Rounds can be edited (reschedule) while pending; each edit adds an `interview_updated` event with old and new time.

### 16.6 Qualified candidates

`/bodhidesk/qualified`: table of applications with status `qualified` (toggle "Include hired"). Columns: Candidate, Job, Qualified on (`status_changed_at`), rounds passed, last interviewer, Resume, actions (Open, Mark hired). Filter by job. Sorted by most recently qualified.

### 16.7 Dashboard

Stat cards (open jobs, applications in the last 7 days, awaiting review (`new`), interviews in the next 7 days, qualified), "Upcoming interviews" list (next 10 pending, with candidate, job, time in IST, mode, link), "Recent applications" (latest 8), and when relevant a retention notice (section 19).

### 16.8 Audit log

Actions recorded (action strings): `login`, `login.fail`, `logout`, `password.change`, `password.set_with_token`, `session.revoke`, `admin.create`, `admin.reset_link`, `admin.activate`, `admin.deactivate`, `admin.role`, `admin.delete`, `job.create`, `job.update`, `job.publish`, `job.close`, `job.reopen`, `job.duplicate`, `job.delete`, `application.status`, `application.delete`, `application.bulk_delete`, `resume.open`, `resume.download`, `resume.zip`, `resume.delete`, `interview.schedule`, `interview.update`, `interview.outcome`, `note.add`, `note.edit`, `note.delete`.

The page shows time (IST), admin, action, entity label and a compact detail. Read-only. No delete.

---

## 17. Validation rules

One zod schema per form in `lib/careers/schemas.ts`, used on the client for instant feedback and again on the server as the authority. All strings are trimmed; empty optional strings become `null`. Reject control characters other than newline and tab.

### 17.1 Job

| Field | Rule | To save a draft | To publish |
| --- | --- | --- | --- |
| title | 3 to 100 chars | required | required |
| slug | `^[a-z0-9]+(-[a-z0-9]+)*$`, 3 to 80, unique; on conflict suggest `-2`, `-3`; locked after first publish | required | required |
| department | one of the list in `content/careers.ts` (Engineering, Product, Design, Sales, Marketing, Customer Success, Operations, People, Finance, Other) | required | required |
| employment_type | full_time, part_time, contract, internship | required | required |
| work_mode | onsite, hybrid, remote | required | required |
| locations | 0 to 5 items; city 2 to 60, region 2 to 60, country ISO alpha-2 | optional | at least 1 unless remote |
| remote_countries | ISO alpha-2 codes, up to 10 | optional | at least 1 when remote |
| internship_paid | boolean | required when internship | same |
| duration_value / unit | 1 to 104 weeks or 1 to 36 months | required when internship; optional for contract; must be empty for full_time and part_time | same |
| experience_min_years | 0 to 40, step 0.5 | required (default 0) | required |
| experience_max_years | min to 50 | optional | optional |
| comp_min / comp_max | integers 0 to 100,000,000; max at least min; both empty for unpaid internship | optional | optional |
| comp_currency | ISO 4217 from a short list (INR, USD, EUR, GBP, AED, SGD) | default INR | |
| comp_period | hour, month, year | required when any amount is set | same |
| comp_visible | boolean, default true | | |
| comp_note | up to 120 | optional | optional |
| openings | integer 1 to 500 | default 1 | required |
| summary | 50 to 300 chars, single paragraph | required | required |
| description | up to 10,000 | required (may be short) | at least 100 chars |
| responsibilities, requirements | arrays, each item 3 to 300 chars, up to 20 items | optional | at least 1 each |
| nice_to_haves, benefits, interview_process | same item rule, up to 20 | optional | optional |
| skills | each 1 to 40 chars, up to 20, de-duplicated case-insensitively | optional | optional |
| education | up to 200 | optional | optional |
| education_level | high_school, diploma, bachelors, masters, certificate | optional | optional |
| work_schedule | up to 120 | optional | optional |
| application_deadline | date | optional | if set, today (IST) or later |
| start_date | date | optional | optional |

System-set, never from the form: `job_code`, `status`, `posted_at`, `closed_at`, `created_by`, `updated_by`, timestamps.

### 17.2 Application

| Field | Rule |
| --- | --- |
| full_name | required, 2 to 80 |
| email | required, valid shape, up to 254, lower-cased |
| phone | required, only digits, spaces, `+ - ( )`; 10 to 15 digits |
| current_location | required, 2 to 80 |
| current_title, current_company | optional, up to 80 |
| experience_years | required, 0 to 50, step 0.5 |
| notice_period | required, one of immediate, 15_days, 30_days, 60_days, 90_days, more_than_90 |
| expected_salary | optional, up to 60 |
| linkedin_url | optional, `https://`, host is `linkedin.com` or ends with `.linkedin.com`, up to 300 |
| portfolio_url | optional, `http://` or `https://` only, up to 300 |
| cover_note | optional, up to 2,000 |
| consent | must be true |
| jobId | UUID |
| resume | required file. Size 1 KB to 3 MB (3,145,728 bytes). Extension `.pdf`, `.doc` or `.docx`. Content must match: PDF starts with `%PDF-`; DOCX starts with `50 4B 03 04` and the bytes contain both `[Content_Types].xml` and `word/`; DOC starts with `D0 CF 11 E0 A1 B1 1A E1`. The browser-reported MIME type is ignored. The stored type and extension come from the detected content. |

Filename sanitising (`lib/careers/filetype.ts`): take the base name only (drop any path), Unicode NFKC, remove control characters, replace everything outside `[A-Za-z0-9._ -]` with `_`, collapse repeats, trim dots and spaces from the ends, cut to 100 characters, replace the extension with the detected one. Empty result becomes `resume.<ext>`.

### 17.3 Admin and auth

| Field | Rule |
| --- | --- |
| admin name | 2 to 80 |
| admin email | valid, up to 254, unique |
| role | owner or hr |
| password | 12 to 128 characters; not equal to the email or name; not in a short built-in list of very common passwords (about 100 entries in `content/careers.ts` or a small constant). No forced character classes. |
| note body | 1 to 4,000 |
| status reason | up to 500; required where section 16.4 says so |
| interview | as the `interviews` table constraints; `scheduled_at` not more than 1 day in the past |

---

## 18. Security rules

### 18.1 Authorisation

- Every admin page, server action and file route calls `requireAdmin()` or `requireOwner()` itself. Server actions are public POST endpoints and must not rely on the page that renders their form.
- Look records up by id in the action and return "not found" for missing ones; never trust a role, status or job id sent from the client beyond what the action re-reads from the database.
- hr cannot reach admin management, the audit log, or deletion of a job that has applications.

### 18.2 CSRF

- All admin mutations are Server Actions (POST only, Next.js compares `Origin` with the host). Do not add `serverActions.allowedOrigins`.
- `POST /api/careers/apply` does its own check: `Origin` must be present and its host must equal `x-forwarded-host` (or `host`). Otherwise 403.
- The session cookie is `SameSite=Lax`. No state changes on GET (file routes only write audit rows).

### 18.3 Output and injection

- SQL only through postgres.js tagged templates or its helpers. Dynamic sort and filter columns come from a fixed allow-list map, never from raw input.
- No `dangerouslySetInnerHTML` for any database text. The only exception stays the existing `JsonLd` helper, which escapes `<`.
- User-supplied URLs (LinkedIn, portfolio, meeting link) are rendered as links only when they parse as `http:` or `https:`; otherwise as plain text.
- CSV in the ZIP: formula-injection guard (section 14.4).

### 18.4 Rate limits (`lib/server/rate-limit.ts`)

Counted in `rate_limit_hits`. IPs are stored as `HMAC-SHA256(APP_SECRET, ip)`. The client IP is the first value of `x-forwarded-for` (set by Vercel).

| Scope | Limit | Action when exceeded |
| --- | --- | --- |
| `login_fail_email` | 5 failures per 15 min per email | Generic "Too many attempts. Try again in 15 minutes." |
| `login_fail_ip` | 20 failures per 15 min per IP | Same |
| `setpw_ip` | 10 per hour per IP | Same style of message |
| `apply_ip` | 5 per hour and 20 per day per IP | 429 |
| `apply_email` | 10 per day per email | 429 |

About one call in fifty also deletes rows older than 2 days. If spam still gets through after launch, add Cloudflare Turnstile to the apply form (later work, needs the owner's account).

### 18.5 Files

- Type decided by content, not by name or browser MIME type. Size enforced by `Content-Length`, by the parsed file size, and by the `resumes.size_bytes` check.
- Stored with `Content-Disposition: attachment`; opened inline only for verified PDFs, from the bucket origin.
- The site never renders or parses resume contents. There is no malware scanning: the panel shows a one-line reminder near the resume actions ("Files come from the public. Open with care.").
- Bucket credentials exist only in server env. No presigned upload URLs exist anywhere.

### 18.6 Secrets and data exposure

- No secret has a `NEXT_PUBLIC_` prefix. `.env*` stays gitignored. Secrets are not printed in chat, logs, errors or commits.
- DTOs only across the server/client boundary (section 9).
- Error messages to the browser are generic; details go to `console.error` on the server without candidate personal data.
- Login and token errors do not reveal whether an email exists.

### 18.7 Headers and indexing

- Section 11.2 headers for `/bodhidesk` and `/api`. Existing site-wide headers stay.
- `robots.txt` disallow plus `X-Robots-Tag` plus `metadata.robots`. No public link to `/bodhidesk`.
- A Content-Security-Policy for the panel is later work (it needs nonces and would interact with the theme script).

---

## 19. Privacy and retention

Changes to `app/privacy/page.tsx` (owner to approve the wording before it ships; bump `PAGE_DATES["/privacy"]`):

- New section with `id: "job-applicants"`: what is collected when someone applies (the form fields, the resume, time of application, a hashed network address for abuse prevention); why (to assess the application and contact the candidate); who sees it (the hiring team only); where it is stored (database and private file storage operated by Railway, Singapore region; site hosted on Vercel); no sale or marketing use.
- Retention line in the existing "How long we keep data" section: applications and resumes are kept for up to 12 months after the role closes, then deleted, unless the candidate is hired or asks for earlier deletion.
- How to ask for access, correction or deletion: email `site.email`; handled within 30 days. Link to `/data-deletion`.
- Add Railway to the list of service providers if that list names providers.

In the panel:

- Deleting an application removes the row, events, notes, interviews and the bucket object (section 14.5). The audit log keeps only the reference code and job code.
- Search by email on the applications list finds every application from one person for a deletion request.
- Retention helper: the applications list accepts `?retention=due`, meaning the job closed more than 12 months ago and the status is not `hired`. The dashboard shows "N applications are past the 12 month retention period" linking to that filter, where bulk delete applies. No automatic deletion in this build.
- The consent timestamp and privacy policy date are stored with each application.

---

## 20. Design notes

- Tokens only: `bg-background`, `bg-card`, `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `text-destructive`, `bg-sidebar` and so on from `app/globals.css`. No hex values in components, no `dark:` variants. Both themes must look right.
- Reuse `Button` (pill; `md` and `lg` on public pages, `sm` allowed in dense admin rows), `Badge`, `Eyebrow`, `Breadcrumbs`, `Container`, `Section`, `SectionHeading`, `Prose`, `ThemeToggle`, `Logo`, `cx`.
- `Badge`: add `destructive: "bg-destructive-soft text-destructive"` to the tones map and the prop type. Nothing else changes.
- Form controls: reuse the exact input classes from `ContactForm` (`rounded-control border bg-card px-3.5 py-2.5 text-body ... focus:border-primary`, `border-destructive` on error, `border-input` otherwise). Extract them into `components/ui/form/` so the apply form and the admin forms share them.
- Typography: `text-hero` only on `/careers`; job titles use `text-h2`; admin page titles `text-h3`; table text `text-small`; labels `text-small font-semibold`; meta text `text-micro`.
- Tables: `bg-card` container with `rounded-card border`, header row `text-micro uppercase tracking-[0.04em] text-muted-foreground`, row separators `divide-y divide-border`, hover `bg-accent`. Horizontal scroll inside the card on small screens.
- Icons from `lucide-react`, 16 to 18 px, `aria-hidden` when decorative.
- Destructive actions use a native `<dialog>` confirm with the action named in the button ("Delete application"), never a bare "OK".
- Accessibility: one H1 per page, labelled controls, visible focus, error summary pattern from `ContactForm`, `aria-live` for result counts and action messages, targets of at least 44 px on public pages, status never conveyed by colour alone (badges carry text).
- Copy: plain and short, same voice as the site. No invented claims about the company.

---

## 21. Emails (later work, not in this build)

No provider is configured, so nothing is sent. Design so it can be added without schema changes:

- Candidate confirmation on apply; admin notification of a new application; interview invitation with calendar file; rejection note.
- Likely shape: one `lib/server/mail.ts` with a provider (for example Resend) behind `MAIL_*` env vars, called with `after()` from the apply handler and the actions, and a no-op when unconfigured.
- Until then the success screen shows the reference code and the panel is the source of truth.

Other later work: CSV export page, Turnstile, panel CSP, scheduled retention job, Google Indexing API pings for job URLs, two-factor login.

---

## 22. Phased build order

Each phase ends with `npm run lint`, `npm run typecheck` and `npm run build` passing, with and without env vars.

| Phase | Work | Done when |
| --- | --- | --- |
| 0. Read | Re-read the Next.js docs listed in section 2. Read `ContactForm`, `contact/page.tsx`, `pricing/page.tsx`, `lib/seo.ts`, `content/nav.ts`. | |
| 1. Foundation | Railway and Vercel setup (section 6). Dependencies. `lib/server/env.ts`, `db.ts`, `crypto.ts`, `password.mjs`. `0001_init.sql`, `db-migrate.mjs`, `admin-create.mjs`. `.env.example`, `vercel.json`. | Migration applied on `dev`; `admin:create` works on `dev`; build passes with no env. |
| 2. Auth and shell | `auth.ts`, `rate-limit.ts`, `audit.ts`, `request.ts`. Login, logout, set-password, account. `SiteChrome`, `AdminShell`, `next.config.ts` headers, `robots.ts`. Admins page and invite links. | Can sign in, sign out, change password, invite an hr admin; marketing header is gone under `/bodhidesk`; headers verified. |
| 3. Jobs | `content/careers.ts`, schemas, `jobs.ts`, job actions, `JobForm`, jobs list, job page, edit, publish/close/reopen/duplicate/delete. | A job can be created, published, edited and closed; job codes increment. |
| 4. Public careers | `/careers`, `/careers/[slug]`, `JobsExplorer`, `richtext.ts`, `format.ts`, JSON-LD, metadata, OG image, sitemap, nav, footer, `PAGE_DATES`, revalidation wiring. | Publishing a job shows it publicly within seconds; Rich Results Test passes. |
| 5. Apply | `storage.ts`, `filetype.ts`, `/api/careers/apply`, `ApplyForm`, all response states. | An application with a resume lands in the DB and the bucket; all error states reachable. |
| 6. Hiring workflow | Applications list and filters, candidate detail, status changes, interviews, notes, timeline, qualified page, dashboard, resume open/download, ZIP, deletes with bucket cleanup, audit page, retention filter, `storage-audit.mjs`. | Full test checklist passes on `dev`. |
| 7. Ship | Privacy policy text (owner approved), README, production migration, deploy, owner bootstrap, first real job, production smoke test. | Section 23.9 passes on production. |

Commit per phase. Do not push Phase 4 to `main` before Phase 5 is ready unless there are no open jobs (an open job with no working apply form must never be live).

---

## 23. Test checklist

Run on `dev` data (local and a Vercel Preview), then the smoke subset on production.

### 23.1 Build and no-env behaviour

- [ ] With no `DATABASE_URL` and no `S3_*`: `npm run build` passes; `/careers` shows the empty state; `/careers/anything` is 404; `sitemap.xml` has static routes only; apply API returns 503; `/bodhidesk` and `/bodhidesk/login` show "not configured".
- [ ] With env set: build passes; existing marketing pages are still static in the build output.
- [ ] `npm run lint` and `npm run typecheck` pass.

### 23.2 Migrations and bootstrap

- [ ] `db:migrate` on an empty database creates everything; a second run reports nothing pending.
- [ ] `admin:create` refuses piped input, hides the password, rejects a short password, creates an owner.
- [ ] `admin:reset` changes the password and signs that admin out everywhere.

### 23.3 Auth

- [ ] Wrong password and unknown email give the same message and similar response time.
- [ ] Sixth failed login for one email within 15 minutes is blocked even with the right password; allowed again after the window.
- [ ] Cookie is `HttpOnly`, `Secure`, `SameSite=Lax`, path `/`, name `__Host-bxd` on HTTPS.
- [ ] Session ends after 8 hours idle (test by editing `last_seen_at`) and after 7 days (edit `expires_at`).
- [ ] Sign out deletes the session row; the old cookie value no longer works.
- [ ] Every `/bodhidesk` page and file route, requested without a cookie, redirects to login or returns 401/404. Check each route in section 10.2 and 10.3.
- [ ] Calling a server action without a session (replay the POST with the cookie removed) is rejected.
- [ ] hr gets 404 on `/bodhidesk/admins` and `/bodhidesk/audit`, and owner-only actions are rejected when replayed as hr.
- [ ] Invite link sets a password once; second use, an expired link and a random token all show the same "not valid" message.
- [ ] Deactivated admin is signed out immediately and cannot sign in.
- [ ] The last owner cannot be demoted, deactivated or deleted.
- [ ] Change password requires the current one and ends other sessions.

### 23.4 Jobs

- [ ] First job of the year gets `BXC-<year>-0001`, the next `-0002`; two jobs created at the same moment get different codes.
- [ ] Draft saves with only the draft-required fields; publish is blocked with clear field errors until complete.
- [ ] Internship requires paid/unpaid and duration; unpaid clears and hides pay; full-time rejects a duration.
- [ ] Remote requires at least one country and no location; onsite and hybrid require a location.
- [ ] Slug conflict suggests a free slug; slug is read-only after publish.
- [ ] Publish, close, reopen update the public pages within a few seconds (no redeploy).
- [ ] Reopen is refused while the deadline is in the past.
- [ ] Duplicate creates a new draft with a new code and slug.
- [ ] Delete job with applications needs the typed code, is owner-only, and removes all its bucket objects (verify with `storage:audit`).

### 23.5 Public pages and SEO

- [ ] `/careers` lists only accepting jobs; filters and search work; URL query restores filters on reload; works with JavaScript disabled (list visible).
- [ ] Job page shows every filled section and hides empty ones; hidden pay shows no amounts anywhere, including page source and JSON-LD.
- [ ] Draft and unknown slugs are 404. Closed job and job past its deadline show the closed notice, no form, no JobPosting JSON-LD, and a `noindex` robots meta.
- [ ] JobPosting JSON-LD passes the Rich Results Test for: an onsite full-time job with pay; a remote job (has `TELECOMMUTE` and `applicantLocationRequirements`, no `jobLocation`); an unpaid internship (no `baseSalary`, `employmentType` `INTERN`).
- [ ] `sitemap.xml` includes `/careers` and each accepting job, and drops a job after it is closed.
- [ ] `robots.txt` disallows `/bodhidesk` and `/api/`. `/bodhidesk/login` responds with `X-Robots-Tag: noindex, nofollow, noarchive` and `Cache-Control: no-store`.
- [ ] `/careers` is in the footer, the Resources menu and the HTML sitemap page. Canonical URLs use `https://www.bodhinoxconnect.in`.
- [ ] Light and dark themes both look right on `/careers`, a job page and the form. Check at 375 px, 768 px and 1280 px.
- [ ] Text containing `<script>` in a job description and in a cover note is displayed as text.

### 23.6 Apply

- [ ] Valid PDF, DOC and DOCX applications succeed; the row, the `resumes` row, the `applied` event and the bucket object all exist; the success panel shows the reference code.
- [ ] Rejected with a clear message: no file; 3.1 MB file; `.exe` renamed to `.pdf`; a `.zip` renamed to `.docx`; an image.
- [ ] Each required field missing, invalid email, invalid phone, non-LinkedIn URL in the LinkedIn field, cover note over 2,000 characters, consent unticked: inline error and summary, focus moves to the summary.
- [ ] Same email applying twice to one job gets the "already applied" message; the same email can apply to a different job.
- [ ] Applying to a job closed after the page loaded returns the "just closed" state.
- [ ] Honeypot filled: response looks like success, nothing is stored in the database or the bucket.
- [ ] Sixth application from one IP within an hour is refused with 429.
- [ ] POST from another origin (curl with a foreign `Origin`, and with none) is refused with 403.
- [ ] Simulated database failure after upload leaves no orphan object.
- [ ] Keyboard only and screen reader pass through the whole form.

### 23.7 Hiring workflow

- [ ] Applications list: each filter, search by name, email, phone and ref code, sort, pagination.
- [ ] Only allowed next statuses are offered; a disallowed transition replayed by hand is rejected.
- [ ] Rejecting and reopening require a reason; it shows in the timeline.
- [ ] Two admins changing the same candidate: the second gets the "updated by someone else" message.
- [ ] Scheduling an interview sets status to Interview scheduled, shows the time in IST, enforces link for video and location for in person; a second round gets round 2.
- [ ] Outcome Passed offers Qualified or another round; Failed offers Rejected.
- [ ] Notes: add, edit own, cannot edit another admin's, owner can delete any; each appears in the timeline.
- [ ] Timeline shows applied, every status change, interviews, notes and resume deletion, with the right admin name and time.
- [ ] Qualified page lists exactly the `qualified` candidates; the toggle adds `hired`; Mark hired works.
- [ ] Dashboard numbers match the lists.

### 23.8 Files

- [ ] Download gives a file named `<ref>_<Name>.<ext>` with identical bytes (compare SHA-256 with `resumes.sha256`).
- [ ] Open shows a PDF inline in a new tab; DOC and DOCX download instead.
- [ ] The presigned URL stops working after about 60 seconds, and the raw bucket URL without a signature is refused.
- [ ] The file routes without a session never return a bucket URL.
- [ ] ZIP for a job opens on Windows, contains every resume and `candidates.csv`, respects the status filter, and handles a job with zero resumes (a friendly message, not an empty archive error).
- [ ] ZIP with more than 100 resumes offers parts (seed test data).
- [ ] Delete resume: object gone from the bucket (HeadObject 404), row gone, timeline entry present, application still there.
- [ ] Delete application and bulk delete: rows and objects gone; audit rows have no personal data.
- [ ] `storage:audit` reports zero orphans after all of the above.
- [ ] Every action in section 16.8 produces an audit row.

### 23.9 Production smoke test

- [ ] Owner created by the owner in their own terminal; owner signs in.
- [ ] Post one real job; it appears on `/careers`, in `sitemap.xml`, and passes the Rich Results Test.
- [ ] Submit one test application from a phone; open and download the resume; download the ZIP; walk it to Qualified; delete it; confirm the bucket object is gone.
- [ ] Vercel function logs show no errors and no personal data.
- [ ] Lighthouse on `/careers` and one job page: performance and accessibility in line with the rest of the site.

---

## 24. Open questions for the owner

1. Test environment. The plan creates a second Railway environment (`dev`) with its own small Postgres and bucket for local work and Vercel previews, so tests never touch real candidates. It adds a small monthly cost. OK, or should previews run with no database?
2. Resume size limit of 3 MB (keeps the upload simple and inside Vercel's request limit). Acceptable? Raising it means a direct-to-bucket upload with CORS, which is more work.
3. Careers page copy: the intro paragraph and the "How we hire" steps, plus any perks or office location to mention. We will not invent these.
4. Retention: keep applications for 12 months after a role closes, then delete by hand from the panel. Is 12 months right?
5. Departments list and whether hr admins may delete applications and resumes (the plan allows it, for privacy requests).
6. Railway region: Singapore for both database and bucket (bucket region cannot be changed later). OK?
