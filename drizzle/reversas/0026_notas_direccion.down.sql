-- Reversa de 0026_notas_direccion. Ejecutar a mano con sqlite3 sobre una COPIA de la base y
-- después quitar la entrada 26 de drizzle/meta/_journal.json y la fila correspondiente de
-- __drizzle_migrations. Pierde TODAS las notas de dirección: expórtalas antes si importan.

DROP TABLE IF EXISTS notas_direccion;
