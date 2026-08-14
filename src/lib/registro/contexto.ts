import type { NextResponse } from "next/server";
import type { Aplicacion, TokenRegistro, UsuarioRegistro } from "@prisma/client";
import { leerApiKey, verificarApiKey } from "./apikey";
import { ipDelPedido, registrarEvento } from "./eventos";
import { limitePorPedido } from "./limite";
import { error } from "./respuestas";
import { leerBearer, validarToken } from "./tokens";

// Puerta de entrada común a todos los endpoints de /api/registro/*: aplica el
// límite de uso y autentica a la aplicación que llama. Devuelve la aplicación
// ya validada, o la respuesta de error lista para retornar.

export type Contexto = { aplicacion: Aplicacion };

export async function autenticarAplicacion(
  request: Request,
): Promise<{ contexto: Contexto } | { respuesta: NextResponse }> {
  const apiKey = leerApiKey(request);
  if (!apiKey) {
    return {
      respuesta: error(
        "API_KEY_FALTANTE",
        "Falta la cabecera X-API-Key con la clave de la aplicación",
      ),
    };
  }

  // El límite se aplica antes de tocar la base: si alguien machaca el endpoint
  // con una key inválida, no le pagamos un bcrypt por pedido.
  const ip = ipDelPedido(request);
  const limite = limitePorPedido(apiKey.split("_")[1] ?? "desconocido", ip);
  if (!limite.permitido) {
    return {
      respuesta: error("LIMITE_EXCEDIDO", "Demasiados pedidos, esperá un momento", {
        cabeceras: { "Retry-After": String(limite.reintentar_en) },
      }),
    };
  }

  // Si la base no responde, el error sale con el mismo sobre que todo lo
  // demás: los otros proyectos no tienen que parsear un stack trace de Next.
  let resultado;
  try {
    resultado = await verificarApiKey(apiKey);
  } catch (fallo) {
    console.error("[registro] no se pudo validar la API key", fallo);
    return { respuesta: error("ERROR_INTERNO", "El registro central no está disponible") };
  }

  if (resultado.estado === "invalida") {
    await registrarEvento({
      accion: "API_KEY_INVALIDA",
      request,
      exito: false,
      detalle: `key con prefijo ${apiKey.slice(0, 14)}…`,
    });
    return { respuesta: error("API_KEY_INVALIDA", "La API key no es válida") };
  }

  if (resultado.estado === "inactiva") {
    await registrarEvento({
      accion: "API_KEY_INVALIDA",
      request,
      aplicacion_id: resultado.aplicacion.id,
      exito: false,
      detalle: "aplicación dada de baja",
    });
    return {
      respuesta: error("APLICACION_INACTIVA", "La aplicación está dada de baja"),
    };
  }

  return { contexto: { aplicacion: resultado.aplicacion } };
}

export type ContextoSesion = Contexto & {
  usuario: UsuarioRegistro;
  sesion: TokenRegistro;
  token: string;
};

/**
 * Doble credencial para los endpoints que operan en nombre de una persona:
 * la API key identifica al proyecto y el Bearer identifica al usuario dentro
 * de ese proyecto. Sin las dos cosas no se pasa.
 */
export async function autenticarSesion(
  request: Request,
): Promise<{ contexto: ContextoSesion } | { respuesta: NextResponse }> {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion;
  const { aplicacion } = autenticacion.contexto;

  const token = leerBearer(request);
  if (!token) {
    return {
      respuesta: error(
        "TOKEN_FALTANTE",
        "Falta la cabecera Authorization: Bearer <token> con el token de sesión",
      ),
    };
  }

  const resultado = await validarToken(token, aplicacion.id);
  if (resultado.estado === "expirado") {
    return { respuesta: error("TOKEN_EXPIRADO", "La sesión expiró, hay que volver a loguearse") };
  }
  if (resultado.estado === "invalido") {
    return { respuesta: error("TOKEN_INVALIDO", "El token de sesión no es válido") };
  }

  if (!resultado.usuario.activo) {
    return { respuesta: error("USUARIO_INACTIVO", "La cuenta está dada de baja") };
  }

  return {
    contexto: { aplicacion, usuario: resultado.usuario, sesion: resultado.sesion, token },
  };
}
