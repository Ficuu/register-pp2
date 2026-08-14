import { NextResponse } from "next/server";

// Todas las respuestas de /api/registro/* usan el mismo sobre, para que los
// otros proyectos parseen siempre igual:
//   éxito -> { "ok": true,  "datos": { ... } }
//   error -> { "ok": false, "error": { "codigo": "...", "mensaje": "..." } }
//
// El `codigo` es lo que hay que mirar desde el cliente: el `mensaje` está en
// castellano y puede cambiar de redacción sin aviso.

export type CodigoError =
  | "API_KEY_FALTANTE"
  | "API_KEY_INVALIDA"
  | "APLICACION_INACTIVA"
  | "JSON_INVALIDO"
  | "DATOS_INVALIDOS"
  | "EMAIL_EN_USO"
  | "DOCUMENTO_EN_USO"
  | "ID_EXTERNO_EN_USO"
  | "USUARIO_YA_REGISTRADO"
  | "USUARIO_NO_ENCONTRADO"
  | "CREDENCIALES_INVALIDAS"
  | "USUARIO_INACTIVO"
  | "REGISTRO_SUSPENDIDO"
  | "NO_REGISTRADO_EN_APP"
  | "TOKEN_FALTANTE"
  | "TOKEN_INVALIDO"
  | "TOKEN_EXPIRADO"
  | "LIMITE_EXCEDIDO"
  | "ERROR_INTERNO";

const ESTADO_POR_CODIGO: Record<CodigoError, number> = {
  API_KEY_FALTANTE: 401,
  API_KEY_INVALIDA: 401,
  APLICACION_INACTIVA: 403,
  JSON_INVALIDO: 400,
  DATOS_INVALIDOS: 422,
  EMAIL_EN_USO: 409,
  DOCUMENTO_EN_USO: 409,
  ID_EXTERNO_EN_USO: 409,
  USUARIO_YA_REGISTRADO: 409,
  USUARIO_NO_ENCONTRADO: 404,
  CREDENCIALES_INVALIDAS: 401,
  USUARIO_INACTIVO: 403,
  REGISTRO_SUSPENDIDO: 403,
  NO_REGISTRADO_EN_APP: 403,
  TOKEN_FALTANTE: 401,
  TOKEN_INVALIDO: 401,
  TOKEN_EXPIRADO: 401,
  LIMITE_EXCEDIDO: 429,
  ERROR_INTERNO: 500,
};

export function ok<T>(datos: T, status = 200) {
  return NextResponse.json({ ok: true, datos }, { status });
}

export function error(
  codigo: CodigoError,
  mensaje: string,
  extra?: { detalles?: Record<string, string>; cabeceras?: Record<string, string> },
) {
  return NextResponse.json(
    {
      ok: false,
      error: { codigo, mensaje, ...(extra?.detalles ? { detalles: extra.detalles } : {}) },
    },
    { status: ESTADO_POR_CODIGO[codigo], headers: extra?.cabeceras },
  );
}

/** `await request.json()` explota con body vacío o mal formado; esto no. */
export async function leerJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const cuerpo = await request.json();
    if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
    return cuerpo as Record<string, unknown>;
  } catch {
    return null;
  }
}
