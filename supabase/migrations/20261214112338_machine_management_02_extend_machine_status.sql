-- MACHINE-1.2
-- Extend the existing machine lifecycle with warehouse storage.
--
-- Preserve all existing machine statuses for backward compatibility.
-- Warehouse assignment and lifecycle constraints will be
-- introduced in subsequent migrations.

ALTER TYPE public.machine_status
  ADD VALUE IF NOT EXISTS 'stored';