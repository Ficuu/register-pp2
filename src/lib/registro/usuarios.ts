import type { RegistroApp, UsuarioRegistro } from "@prisma/client";

// Forma en la que el registro central expone un usuario. Es el único lugar
// donde se arma esa estructura, así todos los endpoints devuelven lo mismo.
//
// Nunca sale de acá el `id` interno ni el `password_hash`: los proyectos
// identifican al usuario por `uid` (el mismo string en todos los proyectos).

export type UsuarioPublico = ReturnType<typeof serializarUsuario>;

export function serializarUsuario(usuario: UsuarioRegistro, registro?: RegistroApp | null) {
  return {
    uid: usuario.uid,
    email: usuario.email,
    nombre: usuario.nombre,
    apellido: usuario.apellido,
    telefono: usuario.telefono,
    documento: usuario.documento,
    email_verificado: usuario.email_verificado,
    activo: usuario.activo,
    created_at: usuario.created_at.toISOString(),
    // Datos del vínculo con la aplicación que consulta: cada proyecto ve el
    // suyo y solo el suyo, nunca en qué otros proyectos está esta persona.
    registro: registro
      ? {
          id_externo: registro.id_externo,
          rol_externo: registro.rol_externo,
          estado: registro.estado,
          datos_extra: registro.datos_extra,
          created_at: registro.created_at.toISOString(),
        }
      : null,
  };
}
