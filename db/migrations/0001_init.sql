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
