-- Reversa de 0027_asistencia_llegada. Ejecutar a mano con sqlite3 sobre una COPIA de la base y
-- después quitar la entrada 27 de drizzle/meta/_journal.json y la fila correspondiente de
-- __drizzle_migrations. Pierde: la hora de llegada y el retardo de cada clase. La asistencia
-- (estado de la clase y créditos) no se toca.

ALTER TABLE clases DROP COLUMN retardo_minutos;
ALTER TABLE clases DROP COLUMN llegada_en;
