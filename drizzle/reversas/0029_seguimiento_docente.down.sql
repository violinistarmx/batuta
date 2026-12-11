-- Reversa de 0029_seguimiento_docente. Ejecutar a mano con sqlite3 sobre una COPIA de la base y
-- después quitar la entrada 29 de drizzle/meta/_journal.json y la fila correspondiente de
-- __drizzle_migrations. Solo pierde la marca de «última visita» del seguimiento.

DROP TABLE IF EXISTS seguimiento_visto;
