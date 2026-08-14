/**
 * Verificaciones que no necesitan base de datos: formato y validación de API
 * keys, hasheo de tokens, reglas de los campos y límites de uso.
 *
 *   npm run verificar     (corre tsc --noEmit y después esto)
 *
 * Lo que sí necesita MySQL (alta, login, sesión) se prueba a mano con los
 * curl de docs/api-registro-central.md.
 */
import assert from "assert";
import bcrypt from "bcryptjs";
import { generarApiKey, hashearApiKey, leerApiKey, partirApiKey } from "../src/lib/registro/apikey";
import { hashearToken, leerBearer } from "../src/lib/registro/tokens";
import { Validador, normalizarEmail } from "../src/lib/registro/validacion";
import {
  limitePorPedido,
  limpiarLoginFallido,
  loginBloqueado,
  registrarLoginFallido,
} from "../src/lib/registro/limite";

const pedido = (cabeceras: Record<string, string>) =>
  new Request("http://localhost", { headers: cabeceras });

const casos: Array<[string, () => void | Promise<void>]> = [
  [
    "la API key valida contra su hash y una alterada no",
    async () => {
      const { apiKey } = generarApiKey();
      const hash = await hashearApiKey(apiKey);
      assert.ok(await bcrypt.compare(apiKey, hash));
      assert.ok(!(await bcrypt.compare(`${apiKey}x`, hash)));
    },
  ],
  [
    "el secreto en base64url puede contener '_' y la key igual se parsea",
    () => {
      // Regresión: partir por "_" esperando 3 partes rompía ~la mitad de las
      // keys generadas, porque el alfabeto base64url incluye "_".
      let conGuionBajo = 0;
      for (let i = 0; i < 2000; i++) {
        const { apiKey, prefijo } = generarApiKey();
        const partida = partirApiKey(apiKey);
        assert.ok(partida, `no parseó la key ${apiKey}`);
        assert.strictEqual(partida.prefijo, prefijo);
        if (apiKey.slice(15).includes("_")) conGuionBajo++;
      }
      assert.ok(conGuionBajo > 100, "la muestra tiene que incluir keys con '_' en el secreto");
    },
  ],
  [
    "las keys mal formadas se rechazan sin tocar la base",
    () => {
      const malas = [
        "",
        "pp2",
        "pp2_abc",
        `otro_0123456789_${"x".repeat(40)}`,
        `pp2_ZZZZZZZZZZ_${"x".repeat(40)}`,
        "pp2_0123456789_corto",
      ];
      for (const mala of malas) assert.strictEqual(partirApiKey(mala), null, `debería rechazar: ${mala}`);
    },
  ],
  [
    "la API key se lee de X-API-Key o de Authorization: ApiKey",
    () => {
      const { apiKey } = generarApiKey();
      assert.strictEqual(leerApiKey(pedido({ "x-api-key": apiKey })), apiKey);
      assert.strictEqual(leerApiKey(pedido({ authorization: `ApiKey ${apiKey}` })), apiKey);
      assert.strictEqual(leerApiKey(pedido({ authorization: `Bearer ${apiKey}` })), null);
      assert.strictEqual(leerApiKey(pedido({})), null);
    },
  ],
  [
    "el token de sesión se lee solo del Bearer y se hashea estable",
    () => {
      assert.strictEqual(leerBearer(pedido({ authorization: "Bearer reg_abc" })), "reg_abc");
      assert.strictEqual(leerBearer(pedido({ authorization: "ApiKey pp2_abc" })), null);
      assert.strictEqual(hashearToken("reg_hola").length, 64);
      assert.strictEqual(hashearToken("reg_hola"), hashearToken("reg_hola"));
      assert.notStrictEqual(hashearToken("reg_hola"), hashearToken("reg_chau"));
    },
  ],
  [
    "el email se normaliza y los campos inválidos quedan detallados",
    () => {
      assert.strictEqual(normalizarEmail("  Facu@ISFT177.EDU.ar "), "facu@isft177.edu.ar");

      const v = new Validador();
      assert.strictEqual(v.email("email", "no-es-email"), null);
      assert.strictEqual(v.password("password", "corta"), null);
      assert.strictEqual(v.campo("nombre", "  Facundo ", { min: 2, max: 100, obligatorio: true }), "Facundo");
      assert.strictEqual(v.telefono("telefono", "+54 9 2281 555555"), "+54 9 2281 555555");
      assert.deepStrictEqual(Object.keys(v.detalles).sort(), ["email", "password"]);
      assert.strictEqual(v.valido, false);
    },
  ],
  [
    "la contraseña se corta en 72 bytes (límite de bcrypt) y datos_extra acepta objetos",
    () => {
      const v = new Validador();
      assert.strictEqual(v.password("password", "a".repeat(73)), null);
      assert.strictEqual(v.datosExtra("datos_extra", { legajo: 123 })?.legajo, 123);
      assert.strictEqual(v.datosExtra("datos_extra", ["no", "es", "objeto"]), null);
    },
  ],
  [
    "el límite de uso corta por aplicación + IP",
    () => {
      const ip = "1.2.3.4";
      assert.strictEqual(limitePorPedido("abc1230000", ip).permitido, true);
      let ultimo = limitePorPedido("abc1230000", ip);
      for (let i = 0; i < 70; i++) ultimo = limitePorPedido("abc1230000", ip);
      assert.strictEqual(ultimo.permitido, false, "corta pasados los 60 pedidos por minuto");
      assert.strictEqual(limitePorPedido("abc1230000", "9.9.9.9").permitido, true, "otra IP no se ve afectada");
    },
  ],
  [
    "el freno de fuerza bruta es por aplicación y lo limpia un login válido",
    () => {
      assert.strictEqual(loginBloqueado(1, "a@b.com").permitido, true);
      for (let i = 0; i < 9; i++) registrarLoginFallido(1, "a@b.com");
      assert.strictEqual(loginBloqueado(1, "a@b.com").permitido, false, "bloquea tras 8 fallidos");
      assert.strictEqual(loginBloqueado(2, "a@b.com").permitido, true, "no afecta a otra aplicación");
      limpiarLoginFallido(1, "a@b.com");
      assert.strictEqual(loginBloqueado(1, "a@b.com").permitido, true);
    },
  ],
];

async function main() {
  let fallidas = 0;

  for (const [nombre, prueba] of casos) {
    try {
      await prueba();
      console.log(`  ✓ ${nombre}`);
    } catch (fallo) {
      fallidas++;
      console.error(`  ✗ ${nombre}`);
      console.error(`      ${fallo instanceof Error ? fallo.message : fallo}`);
    }
  }

  console.log(`\n${casos.length - fallidas}/${casos.length} verificaciones OK\n`);
  if (fallidas > 0) process.exitCode = 1;
}

main();
