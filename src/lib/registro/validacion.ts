import { CONFIG_REGISTRO } from "./config";

// Validación a mano, sin dependencias nuevas: el proyecto no usa zod y no vale
// la pena sumar una librería para cinco campos.

export type Detalles = Record<string, string>;

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RE_TELEFONO = /^[+]?[\d\s()-]{6,30}$/;

/** El email es la identidad en todo PP2: se guarda siempre normalizado. */
export function normalizarEmail(valor: unknown): string {
  return typeof valor === "string" ? valor.trim().toLowerCase() : "";
}

export function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

export function textoOpcional(valor: unknown): string | null {
  const limpio = texto(valor);
  return limpio.length > 0 ? limpio : null;
}

type ReglaTexto = { min?: number; max: number; obligatorio?: boolean };

export class Validador {
  readonly detalles: Detalles = {};

  campo(nombre: string, valor: unknown, regla: ReglaTexto): string | null {
    const limpio = texto(valor);

    if (limpio.length === 0) {
      if (regla.obligatorio) this.detalles[nombre] = "Es obligatorio";
      return null;
    }
    if (regla.min !== undefined && limpio.length < regla.min) {
      this.detalles[nombre] = `Debe tener al menos ${regla.min} caracteres`;
      return null;
    }
    if (limpio.length > regla.max) {
      this.detalles[nombre] = `No puede superar los ${regla.max} caracteres`;
      return null;
    }
    return limpio;
  }

  email(nombre: string, valor: unknown): string | null {
    const limpio = normalizarEmail(valor);
    if (limpio.length === 0) {
      this.detalles[nombre] = "Es obligatorio";
      return null;
    }
    if (limpio.length > 150) {
      this.detalles[nombre] = "No puede superar los 150 caracteres";
      return null;
    }
    if (!RE_EMAIL.test(limpio)) {
      this.detalles[nombre] = "No tiene formato de email";
      return null;
    }
    return limpio;
  }

  // Longitud en bytes, no en caracteres: bcrypt trunca en 72 bytes y un
  // acento o un emoji ocupan más de uno.
  password(nombre: string, valor: unknown): string | null {
    if (typeof valor !== "string" || valor.length === 0) {
      this.detalles[nombre] = "Es obligatoria";
      return null;
    }
    if (valor.length < CONFIG_REGISTRO.PASSWORD_MIN) {
      this.detalles[nombre] = `Debe tener al menos ${CONFIG_REGISTRO.PASSWORD_MIN} caracteres`;
      return null;
    }
    if (Buffer.byteLength(valor, "utf8") > CONFIG_REGISTRO.PASSWORD_MAX) {
      this.detalles[nombre] = `No puede superar los ${CONFIG_REGISTRO.PASSWORD_MAX} bytes`;
      return null;
    }
    return valor;
  }

  telefono(nombre: string, valor: unknown): string | null {
    const limpio = textoOpcional(valor);
    if (limpio === null) return null;
    if (!RE_TELEFONO.test(limpio)) {
      this.detalles[nombre] = "No tiene formato de teléfono";
      return null;
    }
    return limpio;
  }

  /** `datos_extra` es libre, pero tiene que ser un objeto JSON acotado. */
  datosExtra(nombre: string, valor: unknown): Record<string, unknown> | null {
    if (valor === undefined || valor === null) return null;
    if (typeof valor !== "object" || Array.isArray(valor)) {
      this.detalles[nombre] = "Debe ser un objeto JSON";
      return null;
    }
    if (JSON.stringify(valor).length > 2000) {
      this.detalles[nombre] = "No puede superar los 2000 caracteres serializado";
      return null;
    }
    return valor as Record<string, unknown>;
  }

  get valido(): boolean {
    return Object.keys(this.detalles).length === 0;
  }
}
