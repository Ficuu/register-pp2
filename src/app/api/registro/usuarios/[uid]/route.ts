import { Prisma, type EstadoRegistro } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { autenticarAplicacion } from "@/lib/registro/contexto";
import { registrarEvento } from "@/lib/registro/eventos";
import { error, leerJson, ok } from "@/lib/registro/respuestas";
import { serializarUsuario } from "@/lib/registro/usuarios";
import { Validador } from "@/lib/registro/validacion";

// GET   /api/registro/usuarios/{uid} — datos de un usuario de esta aplicación
// PATCH /api/registro/usuarios/{uid} — edita el vínculo con esta aplicación
//
// El alcance es siempre la aplicación que llama: si el uid existe en el padrón
// pero no está registrado acá, la respuesta es 404. Un proyecto no puede
// enumerar los usuarios de otro ni averiguar dónde más está registrada
// una persona.

type Params = { params: { uid: string } };

async function buscarRegistro(uid: string, aplicacionId: number) {
  return prisma.registroApp.findFirst({
    where: { aplicacion_id: aplicacionId, usuario: { uid } },
    include: { usuario: true },
  });
}

export async function GET(request: Request, { params }: Params) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  const registro = await buscarRegistro(params.uid, aplicacion.id);
  if (!registro) {
    return error("USUARIO_NO_ENCONTRADO", "No hay un usuario con ese uid en esta aplicación");
  }

  await registrarEvento({
    accion: "CONSULTA",
    request,
    aplicacion_id: aplicacion.id,
    usuario_id: registro.usuario_id,
    email: registro.usuario.email,
  });

  return ok({ usuario: serializarUsuario(registro.usuario, registro) });
}

/**
 * Solo toca `reg_registros`, o sea lo que es propio de esta aplicación:
 * `id_externo`, `rol_externo`, `datos_extra` y `estado` (para suspender o dar
 * de baja a alguien en este proyecto sin afectar su cuenta en los demás).
 *
 * Los datos personales no se editan por acá: eso lo hace la propia persona en
 * PATCH /api/registro/sesion, con su token. Un proyecto no puede cambiarle el
 * nombre ni la contraseña a un usuario de todo PP2.
 */
export async function PATCH(request: Request, { params }: Params) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  const registro = await buscarRegistro(params.uid, aplicacion.id);
  if (!registro) {
    return error("USUARIO_NO_ENCONTRADO", "No hay un usuario con ese uid en esta aplicación");
  }

  const cuerpo = await leerJson(request);
  if (!cuerpo) return error("JSON_INVALIDO", "El cuerpo del pedido debe ser un objeto JSON");

  const v = new Validador();
  const datos: Prisma.RegistroAppUpdateInput = {};

  if (cuerpo.id_externo !== undefined) {
    datos.id_externo =
      cuerpo.id_externo === null ? null : v.campo("id_externo", cuerpo.id_externo, { max: 64 });
  }
  if (cuerpo.rol_externo !== undefined) {
    datos.rol_externo =
      cuerpo.rol_externo === null ? null : v.campo("rol_externo", cuerpo.rol_externo, { max: 50 });
  }
  if (cuerpo.datos_extra !== undefined) {
    datos.datos_extra =
      cuerpo.datos_extra === null
        ? Prisma.DbNull
        : ((v.datosExtra("datos_extra", cuerpo.datos_extra) ?? Prisma.DbNull) as
            | Prisma.InputJsonObject
            | typeof Prisma.DbNull);
  }
  if (cuerpo.estado !== undefined) {
    const estado = String(cuerpo.estado).toUpperCase();
    const estadosValidos = ["ACTIVO", "SUSPENDIDO", "BAJA"];
    if (!estadosValidos.includes(estado)) {
      v.detalles.estado = `Debe ser uno de: ${estadosValidos.join(", ")}`;
    } else {
      datos.estado = estado as EstadoRegistro;
    }
  }

  if (!v.valido) {
    return error("DATOS_INVALIDOS", "Hay campos con errores", { detalles: v.detalles });
  }
  if (Object.keys(datos).length === 0) {
    return error("DATOS_INVALIDOS", "No hay nada para actualizar", {
      detalles: { cuerpo: "Mandá al menos un campo: id_externo, rol_externo, datos_extra o estado" },
    });
  }

  try {
    const actualizado = await prisma.registroApp.update({ where: { id: registro.id }, data: datos });

    await registrarEvento({
      accion: "ACTUALIZACION",
      request,
      aplicacion_id: aplicacion.id,
      usuario_id: registro.usuario_id,
      email: registro.usuario.email,
      detalle: `vínculo: ${Object.keys(datos).join(", ")}`,
    });

    return ok({ usuario: serializarUsuario(registro.usuario, actualizado) });
  } catch (fallo) {
    if (fallo instanceof Prisma.PrismaClientKnownRequestError && fallo.code === "P2002") {
      return error("ID_EXTERNO_EN_USO", "Ese id_externo ya está usado en esta aplicación");
    }
    console.error("[registro] actualización de vínculo fallida", fallo);
    return error("ERROR_INTERNO", "No se pudieron guardar los cambios");
  }
}
