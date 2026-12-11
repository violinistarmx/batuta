-- Reversa de 0028_receso_academico. Ejecutar a mano con sqlite3 sobre una COPIA de la base y
-- después quitar la entrada 28 de drizzle/meta/_journal.json y la fila correspondiente de
-- __drizzle_migrations.
--
-- ANTES: las inscripciones en receso (estado 'suspendida') volverían a verse como una baja a medias.
-- Reincorpóralas desde el sistema, o ejecuta el primer UPDATE para dejarlas activas.

UPDATE inscripciones SET estado = 'activa' WHERE estado = 'suspendida';
ALTER TABLE inscripciones DROP COLUMN receso_motivo;
ALTER TABLE inscripciones DROP COLUMN receso_hasta;
ALTER TABLE inscripciones DROP COLUMN receso_desde;
