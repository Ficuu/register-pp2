import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import type { Aplicacion } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONFIG_REGISTRO } from "./config";

// Formato de la API key: pp2_<prefijo>_<secreto>
//   - `prefijo`  (10 hex) se guarda en claro en reg_aplicaciones.api_key_prefix
//     y sirve para encontrar la fila con un índice único, sin tener que correr
//     bcrypt contra todas las aplicaciones.
//   - `secreto`  (32 bytes en base64url) nunca se guarda: en la base queda el
//     bcrypt de la key completa.
// La key se muestra una única vez, al crear la aplicación con
// `npm run registro:app`. Si se pierde, se regenera.

export const PREFIJO_KEY = "pp2";

export function generarApiKey(): { apiKey: string; prefijo: string } {
  const prefijo = randomBytes(5).toString("hex"); // 10 caracteres
  const secreto = randomBytes(32).toString("base64url");
  return { apiKey: `${PREFIJO_KEY}_${prefijo}_${secreto}`, prefijo };
}

export function hashearApiKey(apiKey: string): Promise<string> {
  return bcrypt.hash(apiKey, CONFIG_REGISTRO.BCRYPT_ROUNDS);
}

// Ojo: el alfabeto base64url incluye "_", así que el secreto puede tener
// guiones bajos adentro. Solo los dos primeros separadores cuentan; todo lo
// que viene después es el secreto.
export function partirApiKey(apiKey: string): { prefijo: string } | null {
  const partes = apiKey.split("_");
  if (partes.length < 3) return null;

  const [marca, prefijo] = partes;
  const secreto = partes.slice(2).join("_");

  if (marca !== PREFIJO_KEY || !/^[0-9a-f]{10}$/.test(prefijo) || secreto.length < 20) return null;
  return { prefijo };
}

/** Lee la API key del pedido: `X-API-Key: pp2_...` o `Authorization: ApiKey pp2_...`. */
export function leerApiKey(request: Request): string | null {
  const directa = request.headers.get("x-api-key");
  if (directa?.trim()) return directa.trim();

  const autorizacion = request.headers.get("authorization");
  if (autorizacion?.toLowerCase().startsWith("apikey ")) {
    const valor = autorizacion.slice(7).trim();
    if (valor) return valor;
  }
  return null;
}

export type ResultadoApiKey =
  | { estado: "ok"; aplicacion: Aplicacion }
  | { estado: "invalida" }
  | { estado: "inactiva"; aplicacion: Aplicacion };

export async function verificarApiKey(apiKey: string): Promise<ResultadoApiKey> {
  const partida = partirApiKey(apiKey);
  if (!partida) return { estado: "invalida" };

  const aplicacion = await prisma.aplicacion.findUnique({
    where: { api_key_prefix: partida.prefijo },
  });
  if (!aplicacion) return { estado: "invalida" };

  const coincide = await bcrypt.compare(apiKey, aplicacion.api_key_hash);
  if (!coincide) return { estado: "invalida" };
  if (!aplicacion.activo) return { estado: "inactiva", aplicacion };

  return { estado: "ok", aplicacion };
}
