import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { autenticarAplicacion } from "@/lib/registro/contexto";
import { registrarEvento } from "@/lib/registro/eventos";
import { limpiarLoginFallido, loginBloqueado, registrarLoginFallido } from "@/lib/registro/limite";
import { error, leerJson, ok } from "@/lib/registro/respuestas";
import { crearSesion } from "@/lib/registro/tokens";
import { serializarUsuario } from "@/lib/registro/usuarios";
import { normalizarEmail } from "@/lib/registro/validacion";

// POST /api/registro/login — verificación de credenciales contra el padrón.
//
// El proyecto que llama no valida contraseñas ni las guarda: manda email +
// password y recibe un token de sesión que después puede consultar en
// GET /api/registro/sesion.

export async function POST(request: Request) {
  const autenticacion = await autenticarAplicacion(request);
  if ("respuesta" in autenticacion) return autenticacion.respuesta;
  const { aplicacion } = autenticacion.contexto;

  const cuerpo = await leerJson(request);
  if (!cuerpo) return error("JSON_INVALIDO", "El cuerpo del pedido debe ser un objeto JSON");

  const email = normalizarEmail(cuerpo.email);
  const password = typeof cuerpo.password === "string" ? cuerpo.password : "";

  if (!email || !password) {
    return error("DATOS_INVALIDOS", "Hay campos con errores", {
      detalles: {
        ...(email ? {} : { email: "Es obligatorio" }),
        ...(password ? {} : { password: "Es obligatoria" }),
      },
    });
  }

  const bloqueo = loginBloqueado(aplicacion.id, email);
  if (!bloqueo.permitido) {
    await registrarEvento({
      accion: "LIMITE_EXCEDIDO",
      request,
      aplicacion_id: aplicacion.id,
      email,
      exito: false,
      detalle: "demasiados intentos fallidos de login",
    });
    return error("LIMITE_EXCEDIDO", "Demasiados intentos fallidos, probá de nuevo más tarde", {
      cabeceras: { "Retry-After": String(bloqueo.reintentar_en) },
    });
  }

  const usuario = await prisma.usuarioRegistro.findUnique({
    where: { email },
    include: { registros: { where: { aplicacion_id: aplicacion.id } } },
  });

  // Si el email no existe igual se corre un bcrypt contra un hash de descarte:
  // así el pedido tarda parecido exista o no la cuenta, y no se puede
  // averiguar quién está registrado midiendo tiempos de respuesta.
  const hashComparacion =
    usuario?.password_hash ?? "$2a$10$invalidoinvalidoinvalidoinvalidoinvalidoinvalidoinvalidoinv";
  const coincide = await bcrypt.compare(password, hashComparacion);

  if (!usuario || !coincide) {
    const intento = registrarLoginFallido(aplicacion.id, email);
    await registrarEvento({
      accion: "LOGIN_FALLIDO",
      request,
      aplicacion_id: aplicacion.id,
      usuario_id: usuario?.id ?? null,
      email,
      exito: false,
      detalle: usuario ? "contraseña incorrecta" : "email inexistente",
    });
    return error("CREDENCIALES_INVALIDAS", "Email o contraseña incorrectos", {
      cabeceras: { "X-Intentos-Restantes": String(intento.restantes) },
    });
  }

  // Contraseña correcta: a partir de acá los errores pueden ser explícitos.
  limpiarLoginFallido(aplicacion.id, email);

  if (!usuario.activo) {
    await registrarEvento({
      accion: "LOGIN_FALLIDO",
      request,
      aplicacion_id: aplicacion.id,
      usuario_id: usuario.id,
      email,
      exito: false,
      detalle: "cuenta inactiva",
    });
    return error("USUARIO_INACTIVO", "La cuenta está dada de baja en el registro central");
  }

  const registro = usuario.registros[0];
  if (!registro) {
    return error(
      "NO_REGISTRADO_EN_APP",
      "El usuario existe en el registro de PP2 pero no está dado de alta en esta aplicación. Registralo con POST /api/registro/usuarios usando su contraseña",
    );
  }
  if (registro.estado !== "ACTIVO") {
    return error("REGISTRO_SUSPENDIDO", `El usuario está ${registro.estado} en esta aplicación`);
  }

  const { token, expira_en } = await crearSesion(usuario.id, aplicacion.id, request);

  await registrarEvento({
    accion: "LOGIN_OK",
    request,
    aplicacion_id: aplicacion.id,
    usuario_id: usuario.id,
    email,
  });

  return ok({
    token,
    expira_en: expira_en.toISOString(),
    usuario: serializarUsuario(usuario, registro),
  });
}
