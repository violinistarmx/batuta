-- Reversa de 0030_fechas_reales_periodo. Ejecutar a mano con sqlite3 sobre una COPIA de la base y
-- después quitar la entrada 30 de drizzle/meta/_journal.json y la fila correspondiente de
-- __drizzle_migrations. Devuelve a cada período sus fechas del plan (un mes desde la renovación);
-- los textos de período de los cargos ya ajustados conservan las fechas reales.

UPDATE ciclos SET inicia_el = inicia_el_plan, termina_el = termina_el_plan WHERE inicia_el_plan IS NOT NULL;
ALTER TABLE ciclos DROP COLUMN inicia_el_plan;
ALTER TABLE ciclos DROP COLUMN termina_el_plan;
