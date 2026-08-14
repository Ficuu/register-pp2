// Parámetros del registro central. Todo tiene default razonable para que un
// proyecto pueda levantarlo sin tocar el .env.

function numeroEnv(nombre: string, porDefecto: number): number {
  const crudo = process.env[nombre];
  if (!crudo) return porDefecto;
  const valor = Number(crudo);
  return Number.isFinite(valor) && valor > 0 ? valor : porDefecto;
}

export const CONFIG_REGISTRO = {
  /** Costo de bcrypt para las contraseñas de reg_usuarios. */
  BCRYPT_ROUNDS: 10,
  /** Duración de los tokens de sesión emitidos en /api/registro/login. */
  TOKEN_TTL_HORAS: numeroEnv("REGISTRO_TOKEN_TTL_HORAS", 24),
  /** Pedidos por minuto que se le permiten a cada API key desde una misma IP. */
  LIMITE_POR_MINUTO: numeroEnv("REGISTRO_LIMITE_POR_MINUTO", 60),
  /** Logins fallidos seguidos (por email + aplicación) antes de bloquear. */
  LOGIN_INTENTOS_MAX: numeroEnv("REGISTRO_LOGIN_INTENTOS_MAX", 8),
  /** Ventana del bloqueo por logins fallidos, en minutos. */
  LOGIN_BLOQUEO_MINUTOS: numeroEnv("REGISTRO_LOGIN_BLOQUEO_MINUTOS", 15),
  /** Contraseña: mínimo propio y máximo impuesto por bcrypt (72 bytes). */
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 72,
  /** Tamaño de página máximo en los listados. */
  PAGINA_MAX: 100,
  PAGINA_DEFAULT: 20,
} as const;
