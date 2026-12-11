-- Receso académico: el alumno sigue inscrito pero su proceso está detenido (por ejemplo, no se
-- dan clases en su sede por ahora). Usa el estado 'suspendida' que ya existía en inscripciones;
-- aquí solo se guarda desde cuándo, hasta cuándo se espera y por qué.
-- La reversa está en drizzle/reversas/0028_receso_academico.down.sql.

ALTER TABLE inscripciones ADD COLUMN receso_desde TEXT;--> statement-breakpoint
ALTER TABLE inscripciones ADD COLUMN receso_hasta TEXT;--> statement-breakpoint
ALTER TABLE inscripciones ADD COLUMN receso_motivo TEXT;
