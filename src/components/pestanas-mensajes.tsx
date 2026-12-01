import Link from "next/link";

/**
 * Pestañas del apartado de Mensajes: los mensajes a las familias y, solo para quien lleva la
 * pizarra de dirección, su libreta privada.
 */
export function PestanasMensajes({ activa, conNotas }: { activa: "mensajes" | "notas"; conNotas: boolean }) {
  if (!conNotas) return null;
  const pestanas = [
    { clave: "mensajes", texto: "Mensajes", href: "/comunicacion" },
    { clave: "notas", texto: "Pizarra", href: "/comunicacion/notas" },
  ] as const;
  return (
    <nav aria-label="Secciones de mensajes" className="mb-5 flex gap-1 border-b border-vs-linea">
      {pestanas.map((p) => (
        <Link
          key={p.clave}
          href={p.href}
          aria-current={activa === p.clave ? "page" : undefined}
          className={`-mb-px border-b-2 px-4 py-2 text-sm no-underline transition ${
            activa === p.clave
              ? "border-vs-naranja font-semibold text-vs-tinta"
              : "border-transparent text-vs-tinta-3 hover:text-vs-tinta"
          }`}
        >
          {p.texto}
        </Link>
      ))}
    </nav>
  );
}
