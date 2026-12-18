import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { db, sqlite } from "./index";
import { recalcularTodosLosPeriodos } from "../lib/datos/fechas-periodo";

migrate(db, { migrationsFolder: "./drizzle" });
console.log("Migraciones aplicadas.");

// Las fechas de cada período salen de sus clases (primera a última, con recuperaciones). Es
// idempotente: en un despliegue sin cambios no toca nada.
const cambiados = recalcularTodosLosPeriodos();
if (cambiados > 0) console.log(`Fechas reales recalculadas en ${cambiados} período(s).`);
sqlite.close();
