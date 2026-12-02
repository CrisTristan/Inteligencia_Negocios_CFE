-- =====================================================================
-- Migración 001 · equipo.num_economico -> equipo.clave_equipo
-- Renombra la columna y su restricción UNIQUE, y quita el prefijo "CC-"
-- de las claves ("CC-RST-001" -> "RST-001").
--
-- Solo para bases ya creadas (los scripts de init/ ya traen el cambio):
--   docker exec -i sigiam-cc-db psql -U sigiam -d sigiam_cc < docker/postgres/migrations/001_clave_equipo.sql
-- =====================================================================
BEGIN;

ALTER TABLE equipo RENAME COLUMN num_economico TO clave_equipo;
ALTER TABLE equipo RENAME CONSTRAINT uq_equipo_economico TO uq_equipo_clave;

UPDATE equipo
   SET clave_equipo = substring(clave_equipo FROM 4)
 WHERE clave_equipo LIKE 'CC-%';

COMMIT;
