import { autenticarAplicacion } from "@/lib/registro/contexto";
import { registrarEvento } from "@/lib/registro/eventos";
import { error, ok } from "@/lib/registro/respuestas";
import { leerBearer, revocarToken, validarToken } from "@/lib/registro/tokens";

// POST /api/registro/logout — cierra la sesión que viaja en el Bearer.
//
// No usa autenticarSesion: un token vencido o ya revocado tiene que poder
// "cerrarse" sin error, para que el proyecto que llama pueda limpiar su lado
// sin tener que distinguir casos.

export async function POST(request: Request) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  const token = leerBearer(request);
  if (!token) {
    return error(
      "TOKEN_FALTANTE",
      "Falta la cabecera Authorization: Bearer <token> con el token a cerrar",
    );
  }

  const resultado = await validarToken(token, aplicacion.id);
  const revocado = await revocarToken(token, aplicacion.id);

  if (revocado && resultado.estado === "ok") {
    await registrarEvento({
      accion: "LOGOUT",
      request,
      aplicacion_id: aplicacion.id,
      usuario_id: resultado.usuario.id,
      email: resultado.usuario.email,
    });
  }

  return ok({ cerrada: revocado });
}
