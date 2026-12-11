-- Pase de lista del maestro: a qué hora llegó el alumno y cuánto fue el retardo.
-- La reversa está en drizzle/reversas/0027_asistencia_llegada.down.sql.

-- Hora real de llegada del alumno (la registra el maestro al recibirlo). NULL = no se registró.
ALTER TABLE clases ADD COLUMN llegada_en INTEGER;--> statement-breakpoint
-- Minutos de retardo respecto del inicio de la clase; 0 si llegó dentro de la tolerancia.
ALTER TABLE clases ADD COLUMN retardo_minutos INTEGER NOT NULL DEFAULT 0;
