import { CONFIG_REGISTRO } from "./config";

// Límite de uso en memoria del proceso. Alcanza para lo que necesita la
// materia (frenar un `for` mal hecho en el proyecto de otro grupo y la fuerza
// bruta contra el login) y no agrega infraestructura.
//
// Limitación conocida y asumida: si el servicio corre en varias instancias,
// cada una lleva su propio conteo. Con una sola instancia en Docker, como está
// planteado, no cambia nada; si algún día se escala, esto se muda a Redis.

type Ventana = { conteo: number; reinicia_en: number };

const ventanas = new Map<string, Ventana>();

// Sin esto el Map crece con cada IP/email que aparece. Se limpia de a ratos,
// aprovechando que ya estamos recorriendo el mapa.
let ultimaLimpieza = Date.now();
const INTERVALO_LIMPIEZA_MS = 5 * 60_000;

function limpiarVencidas(ahora: number): void {
  if (ahora - ultimaLimpieza < INTERVALO_LIMPIEZA_MS) return;
  ultimaLimpieza = ahora;
  for (const [clave, ventana] of ventanas) {
    if (ventana.reinicia_en <= ahora) ventanas.delete(clave);
  }
}

export type ResultadoLimite = {
  permitido: boolean;
  restantes: number;
  /** Segundos que faltan para que se libere la ventana. */
  reintentar_en: number;
};

function consumir(clave: string, maximo: number, ventanaMs: number): ResultadoLimite {
  const ahora = Date.now();
  limpiarVencidas(ahora);

  const actual = ventanas.get(clave);
  if (!actual || actual.reinicia_en <= ahora) {
    ventanas.set(clave, { conteo: 1, reinicia_en: ahora + ventanaMs });
    return { permitido: true, restantes: maximo - 1, reintentar_en: 0 };
  }

  actual.conteo += 1;
  const reintentarEn = Math.ceil((actual.reinicia_en - ahora) / 1000);
  if (actual.conteo > maximo) {
    return { permitido: false, restantes: 0, reintentar_en: reintentarEn };
  }
  return { permitido: true, restantes: maximo - actual.conteo, reintentar_en: reintentarEn };
}

/** Techo general de pedidos por minuto, por aplicación e IP de origen. */
export function limitePorPedido(prefijoKey: string, ip: string | null): ResultadoLimite {
  return consumir(`api:${prefijoKey}:${ip ?? "sin-ip"}`, CONFIG_REGISTRO.LIMITE_POR_MINUTO, 60_000);
}

/**
 * Freno de fuerza bruta: solo cuenta los intentos fallidos, así el que sabe su
 * contraseña nunca se choca con el límite. Se llama después de un login fallido.
 */
export function registrarLoginFallido(aplicacionId: number, email: string): ResultadoLimite {
  return consumir(
    `login:${aplicacionId}:${email}`,
    CONFIG_REGISTRO.LOGIN_INTENTOS_MAX,
    CONFIG_REGISTRO.LOGIN_BLOQUEO_MINUTOS * 60_000,
  );
}

/** Consulta sin consumir intento: ¿este email quedó bloqueado para esta app? */
export function loginBloqueado(aplicacionId: number, email: string): ResultadoLimite {
  const clave = `login:${aplicacionId}:${email}`;
  const actual = ventanas.get(clave);
  const ahora = Date.now();

  if (!actual || actual.reinicia_en <= ahora || actual.conteo <= CONFIG_REGISTRO.LOGIN_INTENTOS_MAX) {
    return { permitido: true, restantes: CONFIG_REGISTRO.LOGIN_INTENTOS_MAX, reintentar_en: 0 };
  }
  return {
    permitido: false,
    restantes: 0,
    reintentar_en: Math.ceil((actual.reinicia_en - ahora) / 1000),
  };
}

/** Un login exitoso borra los fallidos acumulados. */
export function limpiarLoginFallido(aplicacionId: number, email: string): void {
  ventanas.delete(`login:${aplicacionId}:${email}`);
}
