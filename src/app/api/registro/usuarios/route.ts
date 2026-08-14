import { randomUUID } from "crypto";
import bcrypt from "bcryptjs";
import { Prisma, type EstadoRegistro } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CONFIG_REGISTRO } from "@/lib/registro/config";
import { autenticarAplicacion } from "@/lib/registro/contexto";
import { registrarEvento } from "@/lib/registro/eventos";
import { error, leerJson, ok } from "@/lib/registro/respuestas";
import { serializarUsuario } from "@/lib/registro/usuarios";
import { Validador } from "@/lib/registro/validacion";

// POST /api/registro/usuarios  -> alta de un usuario en la aplicación que llama
// GET  /api/registro/usuarios  -> listado de los usuarios registrados en esa app

/**
 * Alta. Dos escenarios, y de ahí sale el campo `vinculado` de la respuesta:
 *
 *  1. El email no existe en el padrón: se crea la identidad (reg_usuarios) y
 *     su vínculo con esta aplicación (reg_registros). `vinculado: false`.
 *
 *  2. El email ya existe porque la persona se registró antes en otro proyecto
 *     de PP2: NO se crea una identidad nueva ni se pisa la contraseña. Se exige
 *     la contraseña que ya tiene para probar que es la misma persona y, si
 *     coincide, se suma el vínculo con esta aplicación. `vinculado: true`.
 *
 * Esa es toda la gracia del registro central: una persona, una contraseña, N
 * proyectos. El proyecto que llama nunca ve ni guarda el hash.
 */
export async function POST(request: Request) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  const cuerpo = await leerJson(request);
  if (!cuerpo) return error("JSON_INVALIDO", "El cuerpo del pedido debe ser un objeto JSON");

  const v = new Validador();
  const nombre = v.campo("nombre", cuerpo.nombre, { min: 2, max: 100, obligatorio: true });
  const apellido = v.campo("apellido", cuerpo.apellido, { min: 2, max: 100, obligatorio: true });
  const email = v.email("email", cuerpo.email);
  const password = v.password("password", cuerpo.password);
  const telefono = v.telefono("telefono", cuerpo.telefono);
  const documento = v.campo("documento", cuerpo.documento, { min: 6, max: 20 });
  const rolExterno = v.campo("rol_externo", cuerpo.rol_externo, { max: 50 });
  const idExterno = v.campo("id_externo", cuerpo.id_externo, { max: 64 });
  const datosExtra = v.datosExtra("datos_extra", cuerpo.datos_extra);

  if (!v.valido || !nombre || !apellido || !email || !password) {
    return error("DATOS_INVALIDOS", "Hay campos con errores", { detalles: v.detalles });
  }

  const existente = await prisma.usuarioRegistro.findUnique({ where: { email } });

  const datosRegistro = {
    aplicacion_id: aplicacion.id,
    id_externo: idExterno,
    rol_externo: rolExterno,
    datos_extra: datosExtra === null ? Prisma.DbNull : (datosExtra as Prisma.InputJsonObject),
  };

  try {
    // --- Escenario 2: la identidad ya existe en el padrón -------------------
    if (existente) {
      const yaRegistrado = await prisma.registroApp.findUnique({
        where: {
          usuario_id_aplicacion_id: { usuario_id: existente.id, aplicacion_id: aplicacion.id },
        },
      });
      if (yaRegistrado) {
        await registrarEvento({
          accion: "ALTA_VINCULADA",
          request,
          aplicacion_id: aplicacion.id,
          usuario_id: existente.id,
          email,
          exito: false,
          detalle: "ya estaba registrado en esta aplicación",
        });
        return error(
          "USUARIO_YA_REGISTRADO",
          "Ese usuario ya está registrado en esta aplicación",
        );
      }

      const coincide = await bcrypt.compare(password, existente.password_hash);
      if (!coincide) {
        await registrarEvento({
          accion: "ALTA_VINCULADA",
          request,
          aplicacion_id: aplicacion.id,
          email,
          exito: false,
          detalle: "contraseña incorrecta al intentar vincular",
        });
        return error(
          "EMAIL_EN_USO",
          "Ese email ya tiene una cuenta en el registro de PP2. Para usarla en esta aplicación hay que ingresar la contraseña de esa cuenta",
        );
      }

      if (!existente.activo) {
        return error("USUARIO_INACTIVO", "La cuenta está dada de baja en el registro central");
      }

      const registro = await prisma.registroApp.create({
        data: { usuario_id: existente.id, ...datosRegistro },
      });

      await registrarEvento({
        accion: "ALTA_VINCULADA",
        request,
        aplicacion_id: aplicacion.id,
        usuario_id: existente.id,
        email,
      });

      return ok(
        { vinculado: true, usuario: serializarUsuario(existente, registro) },
        201,
      );
    }

    // --- Escenario 1: identidad nueva --------------------------------------
    const password_hash = await bcrypt.hash(password, CONFIG_REGISTRO.BCRYPT_ROUNDS);

    const usuario = await prisma.usuarioRegistro.create({
      data: {
        uid: randomUUID(),
        email,
        nombre,
        apellido,
        password_hash,
        telefono,
        documento,
        registros: { create: datosRegistro },
      },
      include: { registros: { where: { aplicacion_id: aplicacion.id } } },
    });

    await registrarEvento({
      accion: "ALTA_USUARIO",
      request,
      aplicacion_id: aplicacion.id,
      usuario_id: usuario.id,
      email,
    });

    return ok(
      { vinculado: false, usuario: serializarUsuario(usuario, usuario.registros[0]) },
      201,
    );
  } catch (fallo) {
    // Dos altas simultáneas con el mismo email/documento/id_externo llegan
    // hasta acá: el índice único de la base es el que decide.
    if (fallo instanceof Prisma.PrismaClientKnownRequestError && fallo.code === "P2002") {
      const campos = (fallo.meta?.target as string[] | undefined) ?? [];
      const objetivo = campos.join(",");

      if (objetivo.includes("documento")) {
        return error("DOCUMENTO_EN_USO", "Ese documento ya está cargado con otro email");
      }
      if (objetivo.includes("id_externo")) {
        return error("ID_EXTERNO_EN_USO", "Ese id_externo ya está usado en esta aplicación");
      }
      if (objetivo.includes("usuario_id")) {
        return error("USUARIO_YA_REGISTRADO", "Ese usuario ya está registrado en esta aplicación");
      }
      return error("EMAIL_EN_USO", "Ese email ya está registrado en el padrón de PP2");
    }

    console.error("[registro] alta fallida", fallo);
    return error("ERROR_INTERNO", "No se pudo completar el registro");
  }
}

/**
 * Listado de los usuarios registrados en la aplicación que llama. Filtros:
 * `buscar` (email, nombre o apellido), `estado`, `pagina`, `tamanio`.
 */
export async function GET(request: Request) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  const params = new URL(request.url).searchParams;

  const pagina = Math.max(1, Number(params.get("pagina")) || 1);
  const tamanioPedido = Number(params.get("tamanio")) || CONFIG_REGISTRO.PAGINA_DEFAULT;
  const tamanio = Math.min(Math.max(1, tamanioPedido), CONFIG_REGISTRO.PAGINA_MAX);

  const buscar = params.get("buscar")?.trim();
  const estado = params.get("estado")?.trim().toUpperCase();
  const estadosValidos = ["ACTIVO", "SUSPENDIDO", "BAJA"];

  if (estado && !estadosValidos.includes(estado)) {
    return error("DATOS_INVALIDOS", "Hay campos con errores", {
      detalles: { estado: `Debe ser uno de: ${estadosValidos.join(", ")}` },
    });
  }

  const where: Prisma.RegistroAppWhereInput = {
    aplicacion_id: aplicacion.id,
    ...(estado ? { estado: estado as EstadoRegistro } : {}),
    ...(buscar
      ? {
          usuario: {
            OR: [
              { email: { contains: buscar } },
              { nombre: { contains: buscar } },
              { apellido: { contains: buscar } },
            ],
          },
        }
      : {}),
  };

  try {
    const [total, registros] = await prisma.$transaction([
      prisma.registroApp.count({ where }),
      prisma.registroApp.findMany({
        where,
        include: { usuario: true },
        orderBy: { created_at: "desc" },
        skip: (pagina - 1) * tamanio,
        take: tamanio,
      }),
    ]);

    return ok({
      total,
      pagina,
      tamanio,
      paginas: Math.max(1, Math.ceil(total / tamanio)),
      usuarios: registros.map((registro) => serializarUsuario(registro.usuario, registro)),
    });
  } catch (fallo) {
    console.error("[registro] listado fallido", fallo);
    return error("ERROR_INTERNO", "No se pudo obtener el listado");
  }
}
