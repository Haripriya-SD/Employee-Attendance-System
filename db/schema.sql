-- =====================================================================
-- HRMS DATABASE SCHEMA (PostgreSQL 14+)
-- v5: shift start/end times are OPTIONAL (timings change often; a shift can be a
--     plain named slot like in RIPPLR, with times added or changed by Admin anytime).
-- v4: shifts are GLOBAL (one list for all locations), created/edited by Admin only;
--     12-hour shifts added; permissions can be marked admin_only.
-- v3: fields aligned with RIPPLR 'Add New Employee' form; contract workers
--     are paid via vendor only (no payslips).
-- v2: HR-only system, single company, status-based attendance (P/A/H),
--     contract workers via vendors, location-scoped HR with admin approvals.
-- Modules: Auth/Admin, Employees, Shifts, Attendance, Leave, Payroll,
--          Costing, Audit
-- Conventions:
--   * Money  = NUMERIC(12,2)  (always 2 decimals, never float)
--   * Times  = TIMESTAMPTZ    (store UTC, show in Asia/Kolkata)
--   * IDs    = BIGINT identity
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS citext;      -- case-insensitive email
CREATE EXTENSION IF NOT EXISTS btree_gist;  -- overlap constraints

-- ---------------------------------------------------------------------
-- 0. ENUMS
-- ---------------------------------------------------------------------
CREATE TYPE employee_status   AS ENUM ('onboarding','active','inactive','on_notice','resigned','terminated');
CREATE TYPE gender_type       AS ENUM ('male','female','other');
CREATE TYPE onboarding_status AS ENUM ('pending','approved','rejected');
CREATE TYPE attendance_status AS ENUM ('present','absent','half_day','on_leave','weekly_off','holiday','missing_checkout');
CREATE TYPE punch_source      AS ENUM ('web','mobile','biometric','manual','system');
CREATE TYPE approval_status   AS ENUM ('none','pending','approved','rejected');
CREATE TYPE leave_status      AS ENUM ('pending','approved','rejected','cancelled');
CREATE TYPE component_type    AS ENUM ('earning','deduction','employer_contribution');
CREATE TYPE calc_type         AS ENUM ('fixed','percent_of_basic','percent_of_gross');
CREATE TYPE payroll_status    AS ENUM ('draft','processed','approved','paid','locked');
CREATE TYPE employment_type   AS ENUM ('direct','contract');
CREATE TYPE request_status    AS ENUM ('pending','approved','rejected','cancelled');

-- ---------------------------------------------------------------------
-- 1. COMMON: updated_at trigger
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END; $$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------
-- 2. ADMINISTRATION: locations, vendors, roles, users
-- ---------------------------------------------------------------------
CREATE TABLE locations (                       -- "Create Location"
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        VARCHAR(20)  NOT NULL UNIQUE,
  name        VARCHAR(120) NOT NULL,
  address     TEXT,
  city        VARCHAR(80),
  state       VARCHAR(80),
  pincode     VARCHAR(10),
  timezone    VARCHAR(50)  NOT NULL DEFAULT 'Asia/Kolkata',
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE vendors (                         -- "Add Vendor" (contract manpower)
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           VARCHAR(150) NOT NULL,
  contact_person VARCHAR(100),
  phone          VARCHAR(20),
  email          CITEXT,
  gstin          VARCHAR(15),
  pan            VARCHAR(10),
  address        TEXT,
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code  VARCHAR(30) NOT NULL UNIQUE,   -- super_admin, hr_admin, regional_admin, payroll, manager, employee
  name  VARCHAR(60) NOT NULL
);

CREATE TABLE permissions (
  id    BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code  VARCHAR(60) NOT NULL UNIQUE,   -- e.g. attendance.edit, payroll.process
  description TEXT,
  admin_only  BOOLEAN NOT NULL DEFAULT FALSE   -- can never be given to Location HR
);

CREATE TABLE role_permissions (
  role_id       BIGINT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE users (                           -- "User Management"
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email          CITEXT NOT NULL UNIQUE,
  password_hash  TEXT   NOT NULL,              -- bcrypt/argon2 only, NEVER plain text
  role_id        BIGINT NOT NULL REFERENCES roles(id),
  employee_id    BIGINT,                       -- FK added after employees table
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_logins  INT NOT NULL DEFAULT 0,
  locked_until   TIMESTAMPTZ,
  last_login_at  TIMESTAMPTZ,
  created_by     BIGINT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE user_locations (                  -- location-scoped access
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  location_id BIGINT NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, location_id)
);

CREATE TABLE password_resets (                 -- "key icon" credential reset
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------
-- 3. EMPLOYEE HUB
-- ---------------------------------------------------------------------
CREATE TABLE departments (
  id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE designations (
  id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE employees (                       -- "Employee List" / "Add Employee"
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_code    VARCHAR(30) NOT NULL UNIQUE,
  full_name        VARCHAR(150) NOT NULL,      -- form: Employee Name
  father_name      VARCHAR(150),               -- form: Father's Name
  gender           gender_type,
  date_of_birth    DATE,
  phone            VARCHAR(20),
  email            CITEXT,
  address          TEXT,
  emergency_contact_name  VARCHAR(100),
  emergency_contact_phone VARCHAR(20),
  location_id      BIGINT NOT NULL REFERENCES locations(id),
  department_id    BIGINT REFERENCES departments(id),
  designation_id   BIGINT REFERENCES designations(id),
  employment_type  employment_type NOT NULL DEFAULT 'direct',
  vendor_id        BIGINT REFERENCES vendors(id),    -- required when contract
  default_shift_id BIGINT,                           -- FK added after shifts table
  reporting_manager_id BIGINT REFERENCES employees(id),
  date_of_joining  DATE NOT NULL,
  date_of_leaving  DATE,
  status           employee_status NOT NULL DEFAULT 'onboarding',
  -- statutory identifiers
  pan              VARCHAR(10),
  aadhaar_number_enc TEXT,                           -- full number, encrypted by app
  aadhaar_hash     TEXT UNIQUE,                      -- salted hash: duplicate check without exposing it
  aadhaar_last4    CHAR(4),                          -- shown on screen as XXXX-XXXX-1234
  uan              VARCHAR(20),                      -- PF
  esi_number       VARCHAR(20),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (date_of_leaving IS NULL OR date_of_leaving >= date_of_joining)
);
CREATE INDEX idx_emp_location ON employees(location_id);
CREATE INDEX idx_emp_status   ON employees(status);
CREATE INDEX idx_emp_vendor   ON employees(vendor_id);

ALTER TABLE users
  ADD CONSTRAINT fk_users_employee FOREIGN KEY (employee_id) REFERENCES employees(id);

CREATE TABLE employee_bank_details (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id    BIGINT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  account_holder VARCHAR(120) NOT NULL,
  bank_name      VARCHAR(100) NOT NULL,
  account_number TEXT NOT NULL,                      -- encrypt at app level
  ifsc           VARCHAR(11) NOT NULL,
  is_primary     BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX uq_emp_primary_bank ON employee_bank_details(employee_id) WHERE is_primary;

CREATE TABLE employee_documents (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id  BIGINT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  doc_type     VARCHAR(40) NOT NULL,                 -- aadhaar, pan, resume, offer_letter
  file_url     TEXT NOT NULL,
  uploaded_by  BIGINT REFERENCES users(id),
  uploaded_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE onboarding_requests (             -- "Onboarding Approvals"
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id   BIGINT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  requested_by  BIGINT NOT NULL REFERENCES users(id),
  status        onboarding_status NOT NULL DEFAULT 'pending',
  reviewed_by   BIGINT REFERENCES users(id),
  reviewed_at   TIMESTAMPTZ,
  remarks       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_onb_status ON onboarding_requests(status);

-- ---------------------------------------------------------------------
-- 4. SHIFTS ("Shift Timing" + "Shift Roster")
-- ---------------------------------------------------------------------
CREATE TABLE shifts (
  id                BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name              VARCHAR(50) NOT NULL,              -- General, Night, 12-Hour
  start_time        TIME,                            -- optional
  end_time          TIME,                            -- optional
  crosses_midnight  BOOLEAN GENERATED ALWAYS AS (COALESCE(end_time <= start_time, FALSE)) STORED,
  break_minutes     INT NOT NULL DEFAULT 0 CHECK (break_minutes >= 0),
  grace_minutes     INT NOT NULL DEFAULT 0 CHECK (grace_minutes >= 0),
  half_day_minutes  INT NOT NULL DEFAULT 240,          -- min worked for half day
  full_day_minutes  INT NOT NULL DEFAULT 480,          -- min worked for full day
  overtime_after_minutes INT,                          -- OT starts after this
  is_active         BOOLEAN NOT NULL DEFAULT TRUE,   -- deactivate instead of delete
  created_by        BIGINT REFERENCES users(id),     -- Admin who created it
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (name),
  CHECK ((start_time IS NULL) = (end_time IS NULL)),   -- both or neither
  CHECK (start_time IS NULL OR end_time <> start_time)
);
-- Shifts have no location column: a shift Admin adds is visible to every location.

ALTER TABLE employees
  ADD CONSTRAINT fk_emp_default_shift FOREIGN KEY (default_shift_id) REFERENCES shifts(id),
  ADD CONSTRAINT chk_contract_vendor CHECK ((employment_type = 'contract') = (vendor_id IS NOT NULL));

CREATE TABLE shift_assignments (               -- roster: one shift per employee per day
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id  BIGINT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  shift_id     BIGINT REFERENCES shifts(id),           -- NULL when is_weekly_off
  work_date    DATE NOT NULL,                          -- date the shift STARTS
  is_weekly_off BOOLEAN NOT NULL DEFAULT FALSE,
  assigned_by  BIGINT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date),
  CHECK (is_weekly_off OR shift_id IS NOT NULL)
);
CREATE INDEX idx_roster_date ON shift_assignments(work_date);

CREATE TABLE holidays (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_id BIGINT REFERENCES locations(id),         -- NULL = all locations
  holiday_date DATE NOT NULL,
  name        VARCHAR(100) NOT NULL,
  UNIQUE (location_id, holiday_date)
);

-- ---------------------------------------------------------------------
-- 5. ATTENDANCE ("Attendance Register")
-- ---------------------------------------------------------------------
CREATE TABLE attendance_imports (              -- "Bulk Upload" log
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_id   BIGINT REFERENCES locations(id),
  month         SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year          SMALLINT NOT NULL,
  file_name     TEXT NOT NULL,
  rows_total    INT NOT NULL DEFAULT 0,
  rows_accepted INT NOT NULL DEFAULT 0,
  rows_rejected INT NOT NULL DEFAULT 0,
  error_report  JSONB,
  uploaded_by   BIGINT NOT NULL REFERENCES users(id),
  uploaded_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- NOTE: attendance is entered as a daily STATUS (P / A / H) in the register.
-- Punch tables and check_in/check_out columns are optional, for a later phase
-- (mobile / biometric). The register works without them.
CREATE TABLE attendance_punches (              -- raw, immutable punch log
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id  BIGINT NOT NULL REFERENCES employees(id),
  punched_at   TIMESTAMPTZ NOT NULL,
  direction    VARCHAR(3) NOT NULL CHECK (direction IN ('in','out')),
  source       punch_source NOT NULL,
  device_id    VARCHAR(60),
  latitude     NUMERIC(9,6),
  longitude    NUMERIC(9,6),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, punched_at, direction)          -- blocks duplicate punches
);
CREATE INDEX idx_punch_emp_time ON attendance_punches(employee_id, punched_at);

CREATE TABLE attendance_records (              -- one row per employee per shift-day
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id      BIGINT NOT NULL REFERENCES employees(id),
  work_date        DATE   NOT NULL,                    -- shift START date (night shift safe)
  shift_id         BIGINT REFERENCES shifts(id),
  check_in         TIMESTAMPTZ,
  check_out        TIMESTAMPTZ,
  worked_minutes   INT NOT NULL DEFAULT 0 CHECK (worked_minutes >= 0),
  late_minutes     INT NOT NULL DEFAULT 0,
  early_exit_minutes INT NOT NULL DEFAULT 0,
  overtime_minutes INT NOT NULL DEFAULT 0 CHECK (overtime_minutes >= 0),
  overtime_status  approval_status NOT NULL DEFAULT 'none',
  overtime_approved_by BIGINT REFERENCES users(id),
  status           attendance_status NOT NULL,
  is_manual        BOOLEAN NOT NULL DEFAULT FALSE,
  import_id        BIGINT REFERENCES attendance_imports(id),
  entered_by       BIGINT REFERENCES users(id),
  is_locked        BOOLEAN NOT NULL DEFAULT FALSE,     -- set when payroll is processed
  remarks          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date),
  CHECK (check_out IS NULL OR check_in IS NULL OR check_out > check_in)
);
CREATE INDEX idx_att_date   ON attendance_records(work_date);
CREATE INDEX idx_att_status ON attendance_records(status);

CREATE TABLE attendance_edits (                -- every manual change, reason mandatory
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  attendance_id BIGINT NOT NULL REFERENCES attendance_records(id),
  edited_by     BIGINT NOT NULL REFERENCES users(id),
  old_values    JSONB NOT NULL,
  new_values    JSONB NOT NULL,
  reason        TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  edited_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Block edits to attendance once locked by payroll
CREATE OR REPLACE FUNCTION block_locked_attendance() RETURNS trigger AS $$
BEGIN
  IF OLD.is_locked AND NEW.is_locked THEN
    RAISE EXCEPTION 'Attendance for % on % is locked (payroll processed)', OLD.employee_id, OLD.work_date;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_att_locked BEFORE UPDATE ON attendance_records
  FOR EACH ROW EXECUTE FUNCTION block_locked_attendance();

-- ---------------------------------------------------------------------
-- 6. LEAVE
-- ---------------------------------------------------------------------
CREATE TABLE leave_types (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code          VARCHAR(10) NOT NULL UNIQUE,           -- CL, SL, EL, LOP
  name          VARCHAR(60) NOT NULL,
  is_paid       BOOLEAN NOT NULL DEFAULT TRUE,
  yearly_quota  NUMERIC(5,2) NOT NULL DEFAULT 0,
  carry_forward BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE leave_balances (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id   BIGINT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type_id BIGINT NOT NULL REFERENCES leave_types(id),
  year          SMALLINT NOT NULL,
  allotted      NUMERIC(5,2) NOT NULL DEFAULT 0,
  used          NUMERIC(5,2) NOT NULL DEFAULT 0,
  UNIQUE (employee_id, leave_type_id, year),
  CHECK (used >= 0)
);

CREATE TABLE leave_requests (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id   BIGINT NOT NULL REFERENCES employees(id),
  leave_type_id BIGINT NOT NULL REFERENCES leave_types(id),
  from_date     DATE NOT NULL,
  to_date       DATE NOT NULL,
  days          NUMERIC(4,1) NOT NULL CHECK (days > 0),   -- supports half days
  reason        TEXT,
  status        leave_status NOT NULL DEFAULT 'pending',
  reviewed_by   BIGINT REFERENCES users(id),
  reviewed_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (to_date >= from_date)
);
CREATE INDEX idx_leave_dates ON leave_requests(from_date, to_date);
-- Prevent overlapping active leaves for the same employee
ALTER TABLE leave_requests ADD CONSTRAINT no_overlapping_leave
  EXCLUDE USING gist (employee_id WITH =, daterange(from_date, to_date, '[]') WITH &&)
  WHERE (status IN ('pending','approved'));

-- ---------------------------------------------------------------------
-- 7. PAYROLL ("Pay Details", "Set Allowance", "Payroll Process", "Payslip")
-- ---------------------------------------------------------------------
CREATE TABLE salary_components (               -- "Set Allowance": master list
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  code        VARCHAR(20) NOT NULL UNIQUE,             -- BASIC, HRA, PF_EE, ESI_EE, PT, TDS
  name        VARCHAR(80) NOT NULL,
  type        component_type NOT NULL,
  calc        calc_type NOT NULL DEFAULT 'fixed',
  is_taxable  BOOLEAN NOT NULL DEFAULT TRUE,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE salary_structures (               -- "Pay Details": versioned by date
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id     BIGINT NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  effective_from  DATE NOT NULL,
  effective_to    DATE,
  basic           NUMERIC(12,2) NOT NULL CHECK (basic >= 0),
  pay_basis       VARCHAR(10) NOT NULL DEFAULT 'monthly' CHECK (pay_basis IN ('monthly','daily','hourly')),
  overtime_rate_multiplier NUMERIC(4,2) NOT NULL DEFAULT 2.00,
  pf_applicable   BOOLEAN NOT NULL DEFAULT TRUE,
  esi_applicable  BOOLEAN NOT NULL DEFAULT TRUE,
  pt_applicable   BOOLEAN NOT NULL DEFAULT TRUE,
  created_by      BIGINT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from),
  EXCLUDE USING gist (employee_id WITH =,
                      daterange(effective_from, effective_to, '[]') WITH &&)
);

CREATE TABLE employee_allowances (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  structure_id  BIGINT NOT NULL REFERENCES salary_structures(id) ON DELETE CASCADE,
  component_id  BIGINT NOT NULL REFERENCES salary_components(id),
  amount        NUMERIC(12,2),                         -- used when calc = fixed
  percent       NUMERIC(5,2),                          -- used when calc = percent_*
  UNIQUE (structure_id, component_id),
  CHECK (amount IS NOT NULL OR percent IS NOT NULL)
);

CREATE TABLE statutory_rates (                 -- PF / ESI / PT config, not hard-coded
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind          VARCHAR(10) NOT NULL CHECK (kind IN ('PF','ESI','PT')),
  state         VARCHAR(80),                           -- PT varies by state
  employee_pct  NUMERIC(5,2),
  employer_pct  NUMERIC(5,2),
  wage_ceiling  NUMERIC(12,2),
  slab_from     NUMERIC(12,2),
  slab_to       NUMERIC(12,2),
  slab_amount   NUMERIC(12,2),
  effective_from DATE NOT NULL,
  effective_to   DATE
);

CREATE TABLE payroll_runs (                    -- "Payroll Process"
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_id   BIGINT NOT NULL REFERENCES locations(id),
  month         SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year          SMALLINT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  status        payroll_status NOT NULL DEFAULT 'draft',
  processed_by  BIGINT REFERENCES users(id),
  processed_at  TIMESTAMPTZ,
  approved_by   BIGINT REFERENCES users(id),
  approved_at   TIMESTAMPTZ,
  UNIQUE (location_id, month, year)
);

CREATE TABLE payslips (
  id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payroll_run_id   BIGINT NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  employee_id      BIGINT NOT NULL REFERENCES employees(id),
  working_days     NUMERIC(5,2) NOT NULL,
  paid_days        NUMERIC(5,2) NOT NULL,
  lop_days         NUMERIC(5,2) NOT NULL DEFAULT 0,
  overtime_minutes INT NOT NULL DEFAULT 0,
  gross_earnings   NUMERIC(12,2) NOT NULL,
  total_deductions NUMERIC(12,2) NOT NULL,
  employer_cost    NUMERIC(12,2) NOT NULL,            -- gross + employer contributions
  net_pay          NUMERIC(12,2) NOT NULL,
  pdf_url          TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (payroll_run_id, employee_id),
  CHECK (net_pay = gross_earnings - total_deductions)
);

CREATE TABLE payslip_lines (                   -- itemised earnings & deductions
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  payslip_id   BIGINT NOT NULL REFERENCES payslips(id) ON DELETE CASCADE,
  component_id BIGINT NOT NULL REFERENCES salary_components(id),
  type         component_type NOT NULL,
  amount       NUMERIC(12,2) NOT NULL
);

-- Lock attendance when a run is processed (call from application or trigger)
CREATE OR REPLACE FUNCTION lock_attendance_for_run() RETURNS trigger AS $$
BEGIN
  IF NEW.status IN ('processed','approved','paid','locked')
     AND OLD.status = 'draft' THEN
    UPDATE attendance_records ar
       SET is_locked = TRUE
      FROM employees e
     WHERE ar.employee_id = e.id
       AND e.location_id = NEW.location_id
       AND date_part('month', ar.work_date) = NEW.month
       AND date_part('year',  ar.work_date) = NEW.year;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_lock_att AFTER UPDATE ON payroll_runs
  FOR EACH ROW EXECUTE FUNCTION lock_attendance_for_run();

-- ---------------------------------------------------------------------
-- 8. AUDIT LOG
-- ---------------------------------------------------------------------
CREATE TABLE audit_logs (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id     BIGINT REFERENCES users(id),
  action      VARCHAR(40) NOT NULL,                    -- create, update, delete, login, export
  entity      VARCHAR(60) NOT NULL,
  entity_id   BIGINT,
  old_values  JSONB,
  new_values  JSONB,
  ip_address  INET,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_entity ON audit_logs(entity, entity_id);

-- ---------------------------------------------------------------------
-- 9. DASHBOARD + COSTING BOARD VIEWS (live data, no cached numbers)
-- ---------------------------------------------------------------------
CREATE VIEW v_present_today AS
SELECT e.location_id, COUNT(*) AS present_count
FROM attendance_records ar
JOIN employees e ON e.id = ar.employee_id
WHERE ar.work_date = CURRENT_DATE
  AND ar.status IN ('present','half_day')
GROUP BY e.location_id;

CREATE VIEW v_on_leave_today AS
SELECT e.location_id, COUNT(DISTINCT lr.employee_id) AS leave_count
FROM leave_requests lr
JOIN employees e ON e.id = lr.employee_id
WHERE lr.status = 'approved'
  AND CURRENT_DATE BETWEEN lr.from_date AND lr.to_date
GROUP BY e.location_id;

CREATE VIEW v_monthly_payroll_cost AS
SELECT pr.location_id, pr.year, pr.month,
       ROUND(SUM(ps.employer_cost), 2) AS total_cost,
       COUNT(ps.id)                    AS employees_paid
FROM payroll_runs pr
JOIN payslips ps ON ps.payroll_run_id = pr.id
GROUP BY pr.location_id, pr.year, pr.month;

-- ---------------------------------------------------------------------
-- 10. updated_at TRIGGERS
-- ---------------------------------------------------------------------
CREATE TRIGGER trg_upd_locations  BEFORE UPDATE ON locations  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_upd_vendors    BEFORE UPDATE ON vendors    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_upd_users      BEFORE UPDATE ON users      FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_upd_employees  BEFORE UPDATE ON employees  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_upd_attendance BEFORE UPDATE ON attendance_records FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- 11. ACCESS CONTROL, APPROVALS, VENDOR BILLING, SETTINGS
-- ---------------------------------------------------------------------
-- Admin (HR Head) can grant/revoke individual permissions per Location HR user.
-- Effective permission = role default + user grants - user revokes.
CREATE TABLE user_permissions (
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  permission_id BIGINT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  granted       BOOLEAN NOT NULL DEFAULT TRUE,
  granted_by    BIGINT REFERENCES users(id),
  PRIMARY KEY (user_id, permission_id)
);

-- Location HR cannot change sensitive data directly: they raise a request,
-- Admin approves, and the app applies the stored payload.
CREATE TABLE change_requests (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  location_id  BIGINT NOT NULL REFERENCES locations(id),
  request_type VARCHAR(40) NOT NULL,   -- employee_edit, employee_add, shift_change, salary_change, attendance_unlock
  entity       VARCHAR(60) NOT NULL,
  entity_id    BIGINT,
  payload      JSONB NOT NULL,         -- proposed new values
  reason       TEXT NOT NULL CHECK (length(trim(reason)) >= 5),
  status       request_status NOT NULL DEFAULT 'pending',
  requested_by BIGINT NOT NULL REFERENCES users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  BIGINT REFERENCES users(id),
  reviewed_at  TIMESTAMPTZ,
  review_note  TEXT
);
CREATE INDEX idx_cr_status ON change_requests(status, location_id);

-- Contract workers are paid through the vendor: track what we owe each vendor.
ALTER TABLE vendors ADD COLUMN service_charge_pct NUMERIC(5,2) NOT NULL DEFAULT 0;

CREATE TABLE vendor_invoices (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  vendor_id      BIGINT NOT NULL REFERENCES vendors(id),
  location_id    BIGINT NOT NULL REFERENCES locations(id),
  month          SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
  year           SMALLINT NOT NULL,
  worker_count   INT NOT NULL DEFAULT 0,
  paid_days      NUMERIC(10,2) NOT NULL DEFAULT 0,
  base_amount    NUMERIC(12,2) NOT NULL,
  service_charge NUMERIC(12,2) NOT NULL DEFAULT 0,
  total_amount   NUMERIC(12,2) NOT NULL,
  status         VARCHAR(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved','paid')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (vendor_id, location_id, month, year)
);

-- Contract workers are paid through the vendor, so they never get payslips.
CREATE OR REPLACE FUNCTION block_contract_payslip() RETURNS trigger AS $$
BEGIN
  IF (SELECT employment_type FROM employees WHERE id = NEW.employee_id) = 'contract' THEN
    RAISE EXCEPTION 'Contract employee % is paid via vendor; no payslip allowed', NEW.employee_id;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_no_contract_payslip BEFORE INSERT ON payslips
  FOR EACH ROW EXECUTE FUNCTION block_contract_payslip();

-- Admin-only permissions (e.g. shift.manage) cannot be granted to Location HR.
CREATE OR REPLACE FUNCTION block_admin_only_grant() RETURNS trigger AS $$
BEGIN
  IF NEW.granted
     AND (SELECT admin_only FROM permissions WHERE id = NEW.permission_id)
     AND (SELECT r.code FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = NEW.user_id) <> 'admin' THEN
    RAISE EXCEPTION 'This permission is Admin-only and cannot be granted to Location HR';
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_admin_only_grant BEFORE INSERT OR UPDATE ON user_permissions
  FOR EACH ROW EXECUTE FUNCTION block_admin_only_grant();

-- Single company: exactly one settings row.
CREATE TABLE company_settings (
  id            SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  company_name  VARCHAR(150) NOT NULL,
  logo_url      TEXT,
  payroll_cycle_start_day SMALLINT NOT NULL DEFAULT 1,   -- 1 = calendar month
  pf_enabled    BOOLEAN NOT NULL DEFAULT FALSE,           -- switch on later, no redesign
  esi_enabled   BOOLEAN NOT NULL DEFAULT FALSE,
  pt_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
  tds_enabled   BOOLEAN NOT NULL DEFAULT FALSE
);
INSERT INTO company_settings (company_name) VALUES ('My Company');

-- ---------------------------------------------------------------------
-- 12. SEED DATA
-- ---------------------------------------------------------------------
INSERT INTO roles (code, name) VALUES
  ('admin','Admin (HR Head)'),        -- all locations, full access, approves requests
  ('location_hr','Location HR');      -- own locations only, permissions set by Admin

INSERT INTO permissions (code, description) VALUES
  ('employee.view','View employees'), ('employee.create','Add employees (needs approval)'),
  ('employee.edit','Edit employees (needs approval)'),
  ('attendance.view','View attendance register'), ('attendance.edit','Enter/edit attendance'),
  ('attendance.upload','Bulk upload attendance'), ('shift.manage','Manage shifts and roster'),
  ('leave.manage','Manage leave'), ('payroll.view','View payroll'),
  ('payroll.process','Process payroll'), ('payslip.view','View payslips'),
  ('costing.view','View costing board'), ('vendor.manage','Manage vendors'),
  ('user.manage','Manage users'), ('location.manage','Manage locations'),
  ('approvals.review','Review change requests');

UPDATE permissions SET admin_only = TRUE
 WHERE code IN ('shift.manage','location.manage','user.manage','approvals.review');

-- Admin gets everything
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.code = 'admin';

-- Location HR default (Admin can add/remove per user via user_permissions)
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM roles r JOIN permissions p
  ON p.code IN ('employee.view','attendance.view','attendance.edit','attendance.upload','payslip.view')
WHERE r.code = 'location_hr';

INSERT INTO leave_types (code, name, is_paid, yearly_quota) VALUES
  ('CL','Casual Leave',TRUE,12), ('SL','Sick Leave',TRUE,12),
  ('EL','Earned Leave',TRUE,15), ('LOP','Loss of Pay',FALSE,0);

INSERT INTO salary_components (code, name, type, calc) VALUES
  ('BASIC','Basic Salary','earning','fixed'),
  ('HRA','House Rent Allowance','earning','percent_of_basic'),
  ('OT','Overtime','earning','fixed'),
  ('PF_EE','Provident Fund (Employee)','deduction','percent_of_basic'),
  ('ESI_EE','ESI (Employee)','deduction','percent_of_gross'),
  ('PT','Professional Tax','deduction','fixed'),
  ('TDS','Income Tax (TDS)','deduction','fixed'),
  ('PF_ER','Provident Fund (Employer)','employer_contribution','percent_of_basic'),
  ('ESI_ER','ESI (Employer)','employer_contribution','percent_of_gross');

-- Locations seen in the RIPPLR form
INSERT INTO locations (code, name) VALUES
  ('KOL','Kolkata'), ('CHE','Chennai'), ('CBE','Coimbatore'),
  ('JAI','Jaipur'),  ('SUR','Surat');

-- Seeded as plain named slots; Admin can add start/end times later in Shift Timing.
INSERT INTO shifts (name, break_minutes, grace_minutes, full_day_minutes, half_day_minutes) VALUES
  ('Early Morning Shift', 0,  10, 480, 240),
  ('General Shift',       60, 10, 480, 240),
  ('Afternoon Shift',     0,  10, 480, 240),
  ('Night Shift',         0,  10, 480, 240),
  ('12 Hour Day Shift',   60, 10, 660, 330),
  ('12 Hour Night Shift', 60, 10, 660, 330);
