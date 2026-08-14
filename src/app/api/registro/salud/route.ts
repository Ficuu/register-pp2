import { prisma } from "@/lib/prisma";
import { autenticarAplicacion } from "@/lib/registro/contexto";
import { error, ok } from "@/lib/registro/respuestas";

// GET /api/registro/salud — primer llamado que hace cada grupo para saber si
// su API key funciona. Devuelve qué aplicación es y cuántos usuarios tiene
// registrados, sin tocar datos de nadie.

export async function GET(request: Request) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  try {
    const usuarios = await prisma.registroApp.count({ where: { aplicacion_id: aplicacion.id } });

    return ok({
      servicio: "registro-central-pp2",
      base_de_datos: "ok",
      aplicacion: { nombre: aplicacion.nombre, slug: aplicacion.slug },
      usuarios_registrados: usuarios,
      hora: new Date().toISOString(),
    });
  } catch (fallo) {
    console.error("[registro] la base no responde", fallo);
    return error("ERROR_INTERNO", "La base de datos no responde");
  }
}
