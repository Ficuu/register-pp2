import type { AccionRegistro } from "@prisma/client";
import { prisma } from "@/lib/prisma";

// Auditoría de la API (reg_eventos). Sirve para dos cosas concretas:
// que cada grupo pueda ver por qué le rebota una integración, y poder
// reconstruir quién intentó qué si aparece fuerza bruta contra el login.

export function ipDelPedido(request: Request): string | null {
  // Detrás de Docker/proxy el socket es el del proxy: la IP real viene por
  // cabecera. Es informativa (se puede falsear), no se usa para autorizar.
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const primera = forwarded.split(",")[0]?.trim();
    if (primera) return primera.slice(0, 45);
  }
  return request.headers.get("x-real-ip")?.slice(0, 45) ?? null;
}

export function agenteDelPedido(request: Request): string | null {
  return request.headers.get("user-agent")?.slice(0, 255) ?? null;
}

type DatosEvento = {
  accion: AccionRegistro;
  request: Request;
  aplicacion_id?: number | null;
  usuario_id?: number | null;
  email?: string | null;
  exito?: boolean;
  detalle?: string | null;
};

/**
 * Registra el evento sin romper el pedido: si falla el insert de auditoría,
 * se loguea por consola y la operación principal sigue su curso.
 */
export async function registrarEvento(datos: DatosEvento): Promise<void> {
  try {
    await prisma.eventoRegistro.create({
      data: {
        accion: datos.accion,
        aplicacion_id: datos.aplicacion_id ?? null,
        usuario_id: datos.usuario_id ?? null,
        email: datos.email ?? null,
        exito: datos.exito ?? true,
        ip: ipDelPedido(datos.request),
        user_agent: agenteDelPedido(datos.request),
        detalle: datos.detalle?.slice(0, 255) ?? null,
      },
    });
  } catch (fallo) {
    console.error("[registro] no se pudo auditar el evento", datos.accion, fallo);
  }
}
