-- Overtime register (whole hours per day) and the 26th-to-25th pay cycle
CREATE TABLE IF NOT EXISTS overtime_records (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  employee_id  BIGINT NOT NULL REFERENCES employees(id),
  work_date    DATE NOT NULL,
  hours        NUMERIC(4,2) NOT NULL CHECK (hours > 0 AND hours <= 12),
  entered_by   BIGINT REFERENCES users(id),
  import_id    BIGINT REFERENCES attendance_imports(id),
  is_locked    BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (employee_id, work_date)
);
CREATE INDEX IF NOT EXISTS idx_ot_date ON overtime_records(work_date);
-- The company follows a 26th to 25th cycle (this runs only once, see schema_migrations)
UPDATE company_settings SET payroll_cycle_start_day = 26 WHERE id = 1 AND payroll_cycle_start_day = 1;
