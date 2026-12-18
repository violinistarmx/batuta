-- Fechas reales de los períodos: inicia_el/termina_el pasan a ser las de la primera y la última
-- clase que el alumno tomó en el período (con recuperaciones y reposiciones). Las fechas del plan
-- (un mes desde la renovación) se guardan aparte para recalcular y para poder revertir.
-- El recálculo de los períodos existentes lo hace `db:migrate` al terminar (recalcularTodosLosPeriodos).
-- La reversa está en drizzle/reversas/0030_fechas_reales_periodo.down.sql.

ALTER TABLE ciclos ADD COLUMN inicia_el_plan TEXT;
--> statement-breakpoint
ALTER TABLE ciclos ADD COLUMN termina_el_plan TEXT;
--> statement-breakpoint
UPDATE ciclos SET inicia_el_plan = inicia_el, termina_el_plan = termina_el;
