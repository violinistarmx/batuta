-- Pizarra de dirección: la libreta privada del director (objetivos, pendientes, ideas, pensamientos,
-- lluvia de ideas y aprendizajes para la academia). Cada nota es de UNA cuenta: nadie más la ve, tampoco otro director.
-- La reversa está en drizzle/reversas/0026_notas_direccion.down.sql.

CREATE TABLE notas_direccion (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL DEFAULT 'idea' CHECK (tipo IN ('objetivo', 'pendiente', 'idea', 'pensamiento', 'lluvia', 'aprendizaje')),
  titulo TEXT,
  contenido TEXT NOT NULL CHECK (length(trim(contenido)) > 0),
  fijada INTEGER NOT NULL DEFAULT 0,
  -- Objetivos y pendientes: ya se cumplió. En los demás tipos no se usa.
  hecha INTEGER NOT NULL DEFAULT 0,
  creado_en INTEGER NOT NULL DEFAULT (unixepoch()),
  actualizado_en INTEGER NOT NULL DEFAULT (unixepoch())
);--> statement-breakpoint
CREATE INDEX ix_notas_direccion_usuario ON notas_direccion (usuario_id, fijada, actualizado_en);
