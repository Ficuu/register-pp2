import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONFIG_REGISTRO } from "@/lib/registro/config";
import { autenticarSesion } from "@/lib/registro/contexto";
import { registrarEvento } from "@/lib/registro/eventos";
import { error, leerJson, ok } from "@/lib/registro/respuestas";
import { hashearToken } from "@/lib/registro/tokens";
import { serializarUsuario } from "@/lib/registro/usuarios";
import { Validador } from "@/lib/registro/validacion";

// GET   /api/registro/sesion — quién es el dueño de este token
// PATCH /api/registro/sesion — el usuario edita sus propios datos

/**
 * Validación de sesión. Cada proyecto llama a esto en vez de mantener su
 * propia tabla de sesiones: manda su API key + el Bearer del usuario y recibe
 * de vuelta quién es.
 */
export async function GET(request: Request) {
  const autenticacion = await autenticarSesion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion, usuario, sesion } = autenticacion.contexto;

  const registro = await prisma.registroApp.findUnique({
    where: { usuario_id_aplicacion_id: { usuario_id: usuario.id, aplicacion_id: aplicacion.id } },
  });

  // Se puede haber suspendido el vínculo después de emitido el token.
  if (!registro || registro.estado !== "ACTIVO") {
    return error("REGISTRO_SUSPENDIDO", "El usuario ya no está activo en esta aplicación");
  }

  return ok({
    usuario: serializarUsuario(usuario, registro),
    sesion: {
      expira_en: sesion.expira_en.toISOString(),
      created_at: sesion.created_at.toISOString(),
    },
  });
}

/**
 * Edición de los datos propios, con la sesión del usuario como autorización:
 * un proyecto no puede cambiarle el nombre o la contraseña a alguien sin que
 * esa persona esté logueada ahí. Los cambios impactan en todo PP2, porque la
 * identidad es una sola.
 *
 * Para cambiar la contraseña hay que mandar `password_actual` y `password_nueva`.
 * El cambio cierra todas las demás sesiones, en todos los proyectos.
 */
export async function PATCH(request: Request) {
  const autenticacion = await autenticarSesion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion, usuario, token } = autenticacion.contexto;

  const cuerpo = await leerJson(request);
  if (!cuerpo) return error("JSON_INVALIDO", "El cuerpo del pedido debe ser un objeto JSON");

  const v = new Validador();
  const datos: Prisma.UsuarioRegistroUpdateInput = {};

  if (cuerpo.nombre !== undefined) {
    datos.nombre = v.campo("nombre", cuerpo.nombre, { min: 2, max: 100, obligatorio: true }) ?? "";
  }
  if (cuerpo.apellido !== undefined) {
    datos.apellido =
      v.campo("apellido", cuerpo.apellido, { min: 2, max: 100, obligatorio: true }) ?? "";
  }
  if (cuerpo.telefono !== undefined) {
    datos.telefono = cuerpo.telefono === null ? null : v.telefono("telefono", cuerpo.telefono);
  }
  if (cuerpo.documento !== undefined) {
    datos.documento =
      cuerpo.documento === null ? null : v.campo("documento", cuerpo.documento, { min: 6, max: 20 });
  }

  let cambiaPassword = false;
  if (cuerpo.password_nueva !== undefined) {
    const nueva = v.password("password_nueva", cuerpo.password_nueva);
    const actual = typeof cuerpo.password_actual === "string" ? cuerpo.password_actual : "";

    if (!actual) {
      v.detalles.password_actual = "Es obligatoria para cambiar la contraseña";
    } else if (nueva) {
      const coincide = await bcrypt.compare(actual, usuario.password_hash);
      if (!coincide) {
        v.detalles.password_actual = "No coincide con la contraseña actual";
      } else {
        datos.password_hash = await bcrypt.hash(nueva, CONFIG_REGISTRO.BCRYPT_ROUNDS);
        cambiaPassword = true;
      }
    }
  }

  if (!v.valido) {
    return error("DATOS_INVALIDOS", "Hay campos con errores", { detalles: v.detalles });
  }
  if (Object.keys(datos).length === 0) {
    return error("DATOS_INVALIDOS", "No hay nada para actualizar", {
      detalles: { cuerpo: "Mandá al menos un campo" },
    });
  }

  try {
    const actualizado = await prisma.usuarioRegistro.update({
      where: { id: usuario.id },
      data: datos,
    });

    // Al cambiar la contraseña se revocan todas las sesiones menos esta, en
    // todos los proyectos: es el único punto donde eso se puede hacer de una.
    if (cambiaPassword) {
      await prisma.tokenRegistro.updateMany({
        where: {
          usuario_id: usuario.id,
          revocado_en: null,
          NOT: { token_hash: hashearToken(token) },
        },
        data: { revocado_en: new Date() },
      });
    }

    await registrarEvento({
      accion: "ACTUALIZACION",
      request,
      aplicacion_id: aplicacion.id,
      usuario_id: usuario.id,
      email: usuario.email,
      detalle: cambiaPassword ? "datos + contraseña" : "datos de perfil",
    });

    const registro = await prisma.registroApp.findUnique({
      where: { usuario_id_aplicacion_id: { usuario_id: usuario.id, aplicacion_id: aplicacion.id } },
    });

    return ok({
      usuario: serializarUsuario(actualizado, registro),
      sesiones_cerradas: cambiaPassword,
    });
  } catch (fallo) {
    if (fallo instanceof Prisma.PrismaClientKnownRequestError && fallo.code === "P2002") {
      return error("DOCUMENTO_EN_USO", "Ese documento ya está cargado con otro email");
    }
    console.error("[registro] actualización fallida", fallo);
    return error("ERROR_INTERNO", "No se pudieron guardar los cambios");
  }
}
