# Registro central de PP2 — API

Padrón de usuarios común a todos los proyectos de Prácticas Profesionalizantes 2.
Cada proyecto le pega a estos endpoints en vez de manejar su propia tabla de
usuarios con contraseñas.

- **Base URL (desarrollo)**: `http://localhost:3000/api/registro`
- **Formato**: JSON en pedido y respuesta (`Content-Type: application/json`)
- **Tablas**: `reg_aplicaciones`, `reg_usuarios`, `reg_registros`, `reg_tokens`,
  `reg_eventos` (ver [`modelo-datos.md`](modelo-datos.md))

## La idea en tres líneas

1. Una persona = una identidad (`reg_usuarios`), identificada por su email y su `uid`.
2. Esa identidad se **vincula** a cada proyecto donde se registra (`reg_registros`).
3. Las contraseñas viven **solo acá**. Ningún proyecto las guarda ni las valida.

Si alguien ya se registró en el proyecto de otro grupo y después se registra en
el tuyo, no se crea una cuenta nueva: se suma el vínculo, usando la contraseña
que esa persona ya tenía.

## Autenticación

Hay dos credenciales distintas y no se mezclan:

| Credencial | Cabecera | Qué identifica | Dónde se usa |
|---|---|---|---|
| API key | `X-API-Key: pp2_...` | Al **proyecto** | En todos los endpoints |
| Token de sesión | `Authorization: Bearer reg_...` | Al **usuario** logueado | `GET/PATCH /sesion`, `POST /logout` |

La API key también se acepta como `Authorization: ApiKey pp2_...`.

Cada grupo recibe su API key del administrador del registro:

```bash
npm run registro:app -- "Gestión de Turnos" --responsable="Grupo 3" --email=grupo3@isft177.edu.ar
```

La key se muestra **una sola vez** (en la base queda solo su hash bcrypt). Si se
pierde: `npm run registro:app -- --regenerar=<slug>` (la anterior deja de andar).

## Formato de las respuestas

Siempre el mismo sobre, así el cliente parsea igual en todos los casos:

```jsonc
// éxito
{ "ok": true, "datos": { ... } }

// error
{ "ok": false, "error": { "codigo": "EMAIL_EN_USO", "mensaje": "...", "detalles": { "email": "..." } } }
```

Del error mirá siempre el **`codigo`**: el `mensaje` está en castellano y puede
cambiar de redacción. `detalles` aparece solo en `DATOS_INVALIDOS`, con un
mensaje por campo.

| Código | HTTP | Cuándo |
|---|---|---|
| `API_KEY_FALTANTE` | 401 | No mandaste `X-API-Key` |
| `API_KEY_INVALIDA` | 401 | La key no existe o está mal escrita |
| `APLICACION_INACTIVA` | 403 | La aplicación fue dada de baja |
| `JSON_INVALIDO` | 400 | El body no es un objeto JSON |
| `DATOS_INVALIDOS` | 422 | Faltan campos o son inválidos (ver `detalles`) |
| `EMAIL_EN_USO` | 409 | El email ya existe en el padrón y la contraseña enviada no coincide |
| `DOCUMENTO_EN_USO` | 409 | Ese documento ya está cargado con otro email |
| `ID_EXTERNO_EN_USO` | 409 | Ese `id_externo` ya se usó en tu aplicación |
| `USUARIO_YA_REGISTRADO` | 409 | Ya estaba registrado en tu aplicación |
| `USUARIO_NO_ENCONTRADO` | 404 | No hay usuario con ese `uid` en tu aplicación |
| `CREDENCIALES_INVALIDAS` | 401 | Email o contraseña incorrectos |
| `USUARIO_INACTIVO` | 403 | La cuenta está dada de baja en el padrón |
| `REGISTRO_SUSPENDIDO` | 403 | El usuario está `SUSPENDIDO`/`BAJA` en tu aplicación |
| `NO_REGISTRADO_EN_APP` | 403 | La cuenta existe pero no está dada de alta en tu aplicación |
| `TOKEN_FALTANTE` | 401 | Falta el `Authorization: Bearer` |
| `TOKEN_INVALIDO` | 401 | El token no existe, fue revocado o es de otra aplicación |
| `TOKEN_EXPIRADO` | 401 | Venció (24 h por defecto) |
| `LIMITE_EXCEDIDO` | 429 | Demasiados pedidos o demasiados logins fallidos (ver `Retry-After`) |
| `ERROR_INTERNO` | 500 | Problema del registro central |

---

## `GET /salud`

Probá acá primero: dice si tu API key funciona.

```bash
curl -H "X-API-Key: $PP2_API_KEY" http://localhost:3000/api/registro/salud
```

```json
{
  "ok": true,
  "datos": {
    "servicio": "registro-central-pp2",
    "base_de_datos": "ok",
    "aplicacion": { "nombre": "Gestión de Turnos", "slug": "gestion-de-turnos" },
    "usuarios_registrados": 12,
    "hora": "2026-08-11T23:40:00.000Z"
  }
}
```

## `POST /usuarios` — registrar

| Campo | Tipo | Oblig. | Notas |
|---|---|:--:|---|
| `nombre` | string(2-100) | sí | |
| `apellido` | string(2-100) | sí | |
| `email` | string(≤150) | sí | Se normaliza a minúsculas; es la identidad en todo PP2 |
| `password` | string(8-72 bytes) | sí | Si el email ya existe, tiene que ser **la contraseña que ya tenía** |
| `telefono` | string(≤30) | no | |
| `documento` | string(6-20) | no | Único en todo el padrón |
| `rol_externo` | string(≤50) | no | El rol **de tu proyecto** (`ADMIN`, `VENDEDOR`, lo que uses) |
| `id_externo` | string(≤64) | no | El id que ese usuario tiene en **tu** base. Único dentro de tu aplicación |
| `datos_extra` | objeto JSON | no | Lo que necesites guardar (≤2000 caracteres serializado) |

```bash
curl -X POST http://localhost:3000/api/registro/usuarios \
  -H "X-API-Key: $PP2_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "nombre": "Facundo",
    "apellido": "Páez",
    "email": "facundo@isft177.edu.ar",
    "password": "Secreta123!",
    "rol_externo": "ALUMNO",
    "id_externo": "42",
    "datos_extra": { "legajo": "2026-042" }
  }'
```

`201 Created`:

```json
{
  "ok": true,
  "datos": {
    "vinculado": false,
    "usuario": {
      "uid": "0f0d9b3e-9e1a-4a6c-8f6e-6e5b1a4c2d10",
      "email": "facundo@isft177.edu.ar",
      "nombre": "Facundo",
      "apellido": "Páez",
      "telefono": null,
      "documento": null,
      "email_verificado": false,
      "activo": true,
      "created_at": "2026-08-11T23:40:00.000Z",
      "registro": {
        "id_externo": "42",
        "rol_externo": "ALUMNO",
        "estado": "ACTIVO",
        "datos_extra": { "legajo": "2026-042" },
        "created_at": "2026-08-11T23:40:00.000Z"
      }
    }
  }
}
```

**`vinculado`** es lo importante:

- `false` → la cuenta se creó ahora (el email no existía en PP2).
- `true` → la persona ya estaba en el padrón por otro proyecto y quedó vinculada
  a la tuya. Es una cuenta sola: la contraseña sigue siendo la de siempre.

Si el email existe y la contraseña **no** coincide → `409 EMAIL_EN_USO`. Eso no
es un bug: es que esa persona ya tiene cuenta en PP2 y hay que usar esa
contraseña para sumarla a tu proyecto. Mostralo en tu formulario tal cual.

## `POST /login` — verificar credenciales

```bash
curl -X POST http://localhost:3000/api/registro/login \
  -H "X-API-Key: $PP2_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{ "email": "facundo@isft177.edu.ar", "password": "Secreta123!" }'
```

```json
{
  "ok": true,
  "datos": {
    "token": "reg_9vQ2...",
    "expira_en": "2026-08-12T23:40:00.000Z",
    "usuario": { "uid": "0f0d...", "email": "...", "registro": { "rol_externo": "ALUMNO", "estado": "ACTIVO" } }
  }
}
```

El `token` es la sesión de esa persona **en tu aplicación**: no sirve en el
proyecto de otro grupo, aunque la persona esté registrada en los dos.

Tras 8 intentos fallidos seguidos con el mismo email, el registro corta por 15
minutos y responde `429 LIMITE_EXCEDIDO` con `Retry-After`.

## `GET /sesion` — quién es este token

```bash
curl http://localhost:3000/api/registro/sesion \
  -H "X-API-Key: $PP2_API_KEY" \
  -H "Authorization: Bearer $TOKEN"
```

Devuelve `{ usuario, sesion: { expira_en, created_at } }`. Es lo que llamás en
cada pedido protegido de tu proyecto, o una vez al armar tu propia sesión.

## `PATCH /sesion` — el usuario edita sus datos

Requiere el Bearer del usuario: un proyecto **no puede** cambiarle los datos ni
la contraseña a alguien sin que esa persona esté logueada ahí. Los cambios
valen para todo PP2, porque la identidad es una sola.

```bash
# datos personales
curl -X PATCH http://localhost:3000/api/registro/sesion \
  -H "X-API-Key: $PP2_API_KEY" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "telefono": "+54 9 2281 555555" }'

# cambio de contraseña (cierra las demás sesiones, en todos los proyectos)
curl -X PATCH http://localhost:3000/api/registro/sesion \
  -H "X-API-Key: $PP2_API_KEY" -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "password_actual": "Secreta123!", "password_nueva": "OtraMasLarga456!" }'
```

Campos aceptados: `nombre`, `apellido`, `telefono`, `documento` (mandá `null`
para borrar los dos últimos), `password_actual` + `password_nueva`.

## `POST /logout` — cerrar sesión

```bash
curl -X POST http://localhost:3000/api/registro/logout \
  -H "X-API-Key: $PP2_API_KEY" -H "Authorization: Bearer $TOKEN"
```

`{ "ok": true, "datos": { "cerrada": true } }`. Con un token ya vencido o
revocado devuelve `cerrada: false` y **no** es un error: podés limpiar tu lado
igual.

## `GET /usuarios` — listado de tu aplicación

Parámetros: `pagina` (1), `tamanio` (20, máx. 100), `buscar` (email, nombre o
apellido), `estado` (`ACTIVO` | `SUSPENDIDO` | `BAJA`).

```bash
curl -H "X-API-Key: $PP2_API_KEY" \
  "http://localhost:3000/api/registro/usuarios?buscar=paez&pagina=1&tamanio=20"
```

```json
{ "ok": true, "datos": { "total": 1, "pagina": 1, "tamanio": 20, "paginas": 1, "usuarios": [ { "uid": "..." } ] } }
```

Solo devuelve usuarios registrados en **tu** aplicación.

## `GET /usuarios/{uid}` y `PATCH /usuarios/{uid}`

`GET` trae los datos de un usuario tuyo (404 si no está registrado en tu
aplicación, aunque exista en el padrón).

`PATCH` edita **solo el vínculo con tu aplicación**: `id_externo`,
`rol_externo`, `datos_extra`, `estado`. Los datos personales no se tocan desde
acá (eso es `PATCH /sesion`).

```bash
# suspender a alguien en tu proyecto, sin afectar su cuenta en los demás
curl -X PATCH http://localhost:3000/api/registro/usuarios/0f0d9b3e-... \
  -H "X-API-Key: $PP2_API_KEY" -H "Content-Type: application/json" \
  -d '{ "estado": "SUSPENDIDO" }'
```

---

## Ejemplo de integración

Cliente mínimo, sin dependencias, para pegar en cualquier proyecto Node:

```js
const BASE = process.env.PP2_REGISTRO_URL; // http://localhost:3000/api/registro
const KEY = process.env.PP2_API_KEY;

async function pedir(ruta, { metodo = "GET", cuerpo, token } = {}) {
  const respuesta = await fetch(`${BASE}${ruta}`, {
    method: metodo,
    headers: {
      "X-API-Key": KEY,
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });

  const json = await respuesta.json();
  if (!json.ok) {
    const error = new Error(json.error.mensaje);
    error.codigo = json.error.codigo;      // ← esto es lo que conviene mirar
    error.detalles = json.error.detalles;
    throw error;
  }
  return json.datos;
}

export const registrar = (datos) => pedir("/usuarios", { metodo: "POST", cuerpo: datos });
export const login = (email, password) => pedir("/login", { metodo: "POST", cuerpo: { email, password } });
export const sesion = (token) => pedir("/sesion", { token });
export const logout = (token) => pedir("/logout", { metodo: "POST", token });
```

Uso en un registro propio, contemplando la cuenta ya existente:

```js
try {
  const { usuario, vinculado } = await registrar({ nombre, apellido, email, password });
  await db.usuarios.create({ uid_pp2: usuario.uid, nombre, apellido, email });
  if (vinculado) mostrarAviso("Usamos la cuenta que ya tenías en PP2.");
} catch (e) {
  if (e.codigo === "EMAIL_EN_USO") {
    mostrarError("Ese email ya tiene cuenta en PP2: ingresá esa contraseña para usarla acá.");
  } else if (e.codigo === "DATOS_INVALIDOS") {
    mostrarErroresPorCampo(e.detalles);
  } else {
    throw e;
  }
}
```

En tu base guardá el **`uid`**, no el email: el email lo puede llegar a cambiar
la persona, el `uid` no cambia nunca.

## Límites y decisiones

- **Uso**: 60 pedidos por minuto por API key + IP (`REGISTRO_LIMITE_POR_MINUTO`).
  Se lleva en memoria del proceso: con una sola instancia, como corre en Docker,
  alcanza. Si algún día se escala a varias instancias, hay que mudarlo a Redis.
- **Contraseñas**: bcrypt (10 rondas). Máximo 72 bytes, que es el límite del
  algoritmo. Nunca salen del registro central.
- **Tokens**: opacos, 32 bytes al azar; en la base va el SHA-256, no el token.
  Duran 24 h (`REGISTRO_TOKEN_TTL_HORAS`). Son opacos a propósito: ningún grupo
  necesita saber validar un JWT, solo preguntar por `GET /sesion`.
- **Aislamiento entre proyectos**: cada aplicación ve únicamente sus propios
  registros y sesiones. Nadie puede averiguar en qué otros proyectos está
  registrada una persona.
- **Auditoría**: todo queda en `reg_eventos` (altas, logins, fallos, API keys
  inválidas). Es el primer lugar donde mirar cuando un grupo dice "no me anda".
- **Sin verificación de email todavía**: `reg_usuarios.email_verificado` existe
  y queda en `false`; falta el circuito de envío del mail.
