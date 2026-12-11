-- Seguimiento docente (solo dirección): cuándo vio por última vez el director las planeaciones que
-- suben los maestros, para avisarle lo nuevo desde entonces.
-- La reversa está en drizzle/reversas/0029_seguimiento_docente.down.sql.

CREATE TABLE seguimiento_visto (
  usuario_id INTEGER PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
  visto_en INTEGER NOT NULL
);
