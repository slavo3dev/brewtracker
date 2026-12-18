BEGIN;

-- ============================================================
-- 1. Warehouse lifecycle status
-- ============================================================

CREATE TYPE public.warehouse_status AS ENUM (
    'active',
    'archived'
);

-- ============================================================
-- 2. Extend warehouse metadata
-- ============================================================

ALTER TABLE public.warehouses
    ADD COLUMN code text,
    ADD COLUMN status public.warehouse_status
        NOT NULL DEFAULT 'active',
    ADD COLUMN contact_person text,
    ADD COLUMN contact_phone text,
    ADD COLUMN notes text;

-- ============================================================
-- 3. Backfill warehouse codes
-- ============================================================

UPDATE public.warehouses
SET code = 'WH-' || UPPER(LEFT(id::text, 8))
WHERE code IS NULL;

-- Handle potential short UUID collisions.

UPDATE public.warehouses w
SET code = 'WH-' || UPPER(REPLACE(w.id::text, '-', ''))
WHERE EXISTS (
    SELECT 1
    FROM public.warehouses other
    WHERE other.code = w.code
      AND other.id <> w.id
);

-- ============================================================
-- 4. Require warehouse codes
-- ============================================================

ALTER TABLE public.warehouses
    ALTER COLUMN code SET NOT NULL;

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_code_not_blank
        CHECK (BTRIM(code) <> '');

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_code_trimmed
        CHECK (code = BTRIM(code));

-- Case-insensitive warehouse code uniqueness.

CREATE UNIQUE INDEX warehouses_code_unique
    ON public.warehouses (UPPER(code));

-- ============================================================
-- 5. Warehouse metadata validation
-- ============================================================

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_name_not_blank
        CHECK (BTRIM(name) <> '') NOT VALID;

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_region_not_blank
        CHECK (
            region IS NULL
            OR BTRIM(region) <> ''
        ) NOT VALID;

-- ============================================================
-- 6. Geographical validation
-- ============================================================

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_latitude_valid
        CHECK (
            latitude IS NULL
            OR latitude BETWEEN -90 AND 90
        ) NOT VALID;

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_longitude_valid
        CHECK (
            longitude IS NULL
            OR longitude BETWEEN -180 AND 180
        ) NOT VALID;

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_coordinates_paired
        CHECK (
            (latitude IS NULL AND longitude IS NULL)
            OR
            (latitude IS NOT NULL AND longitude IS NOT NULL)
        ) NOT VALID;

ALTER TABLE public.warehouses
    ADD CONSTRAINT warehouses_geofence_radius_positive
        CHECK (
            geofence_radius_meters > 0
            AND geofence_radius_meters < 'Infinity'::double precision
        ) NOT VALID;

-- ============================================================
-- 7. Management indexes
-- ============================================================

CREATE INDEX warehouses_region_idx
    ON public.warehouses (region);

CREATE INDEX warehouses_status_idx
    ON public.warehouses (status);

CREATE INDEX warehouses_name_idx
    ON public.warehouses (name);

COMMIT;