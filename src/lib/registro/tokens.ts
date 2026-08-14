import { createHash, randomBytes } from "crypto";
import type { TokenRegistro, UsuarioRegistro } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONFIG_REGISTRO } from "./config";
import { agenteDelPedido, ipDelPedido } from "./eventos";

// Token opaco de sesión: 32 bytes al azar en base64url, prefijados con `reg_`
// para reconocerlos de un vistazo en un log. En la base solo queda su SHA-256,
// así que ni con la base en la mano se puede armar una sesión ajena.
//
// Es SHA-256 y no bcrypt a propósito: acá el secreto ya tiene 256 bits de
// entropía (no es una contraseña humana adivinable), y el token se valida en
// cada pedido — un hash lento sería un costo grande sin ganancia real.

const PREFIJO_TOKEN = "reg";

export function hashearToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function leerBearer(request: Request): string | null {
  const autorizacion = request.headers.get("authorization");
  if (!autorizacion?.toLowerCase().startsWith("bearer ")) return null;
  const valor = autorizacion.slice(7).trim();
  return valor.length > 0 ? valor : null;
}

export async function crearSesion(
  usuarioId: number,
  aplicacionId: number,
  request: Request,
): Promise<{ token: string; expira_en: Date }> {
  const token = `${PREFIJO_TOKEN}_${randomBytes(32).toString("base64url")}`;
  const expira_en = new Date(Date.now() + CONFIG_REGISTRO.TOKEN_TTL_HORAS * 3600_000);

  await prisma.tokenRegistro.create({
    data: {
      token_hash: hashearToken(token),
      usuario_id: usuarioId,
      aplicacion_id: aplicacionId,
      expira_en,
      ip: ipDelPedido(request),
      user_agent: agenteDelPedido(request),
    },
  });

  // Limpieza oportunista: al abrir una sesión nueva se borran las vencidas de
  // ese mismo usuario, para que reg_tokens no crezca sin control.
  await prisma.tokenRegistro
    .deleteMany({ where: { usuario_id: usuarioId, expira_en: { lt: new Date() } } })
    .catch((fallo) => console.error("[registro] no se pudieron purgar tokens vencidos", fallo));

  return { token, expira_en };
}

export type ResultadoToken =
  | { estado: "ok"; sesion: TokenRegistro; usuario: UsuarioRegistro }
  | { estado: "invalido" }
  | { estado: "expirado" };

/**
 * Valida el token contra la aplicación que lo presenta: una sesión emitida
 * para un proyecto no sirve en otro, aunque el usuario esté registrado en los
 * dos. Cada proyecto ve solo sus propias sesiones.
 */
export async function validarToken(token: string, aplicacionId: number): Promise<ResultadoToken> {
  const sesion = await prisma.tokenRegistro.findUnique({
    where: { token_hash: hashearToken(token) },
    include: { usuario: true },
  });

  if (!sesion || sesion.aplicacion_id !== aplicacionId || sesion.revocado_en) {
    return { estado: "invalido" };
  }
  if (sesion.expira_en <= new Date()) return { estado: "expirado" };

  const { usuario, ...datosSesion } = sesion;
  return { estado: "ok", sesion: datosSesion, usuario };
}

/** Marca la sesión como revocada. Devuelve false si el token no existía. */
export async function revocarToken(token: string, aplicacionId: number): Promise<boolean> {
  const resultado = await prisma.tokenRegistro.updateMany({
    where: { token_hash: hashearToken(token), aplicacion_id: aplicacionId, revocado_en: null },
    data: { revocado_en: new Date() },
  });
  return resultado.count > 0;
}
