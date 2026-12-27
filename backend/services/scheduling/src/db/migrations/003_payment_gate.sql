-- FirstGear Driving School - Course Enrollment Payment Gate
-- Adds payment_invoice_id & payment_status to scheduling enrollments
-- Existing active rows default to 'PAID' for backward compatibility.

ALTER TABLE scheduling.enrollments
  ADD COLUMN IF NOT EXISTS payment_invoice_id UUID,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'PAID';

ALTER TABLE scheduling.enrollments
  DROP CONSTRAINT IF EXISTS enrollments_payment_status_check;
ALTER TABLE scheduling.enrollments
  ADD CONSTRAINT enrollments_payment_status_check
  CHECK (payment_status IN ('PENDING', 'PAID', 'WAIVED'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_enrollments_payment_invoice
  ON scheduling.enrollments (payment_invoice_id)
  WHERE payment_invoice_id IS NOT NULL;

ALTER TABLE scheduling.course_enrollments
  ADD COLUMN IF NOT EXISTS payment_invoice_id UUID,
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'PAID';

ALTER TABLE scheduling.course_enrollments
  DROP CONSTRAINT IF EXISTS course_enrollments_payment_status_check;
ALTER TABLE scheduling.course_enrollments
  ADD CONSTRAINT course_enrollments_payment_status_check
  CHECK (payment_status IN ('PENDING', 'PAID', 'WAIVED'));

CREATE UNIQUE INDEX IF NOT EXISTS uq_course_enrollments_payment_invoice
  ON scheduling.course_enrollments (payment_invoice_id)
  WHERE payment_invoice_id IS NOT NULL;
