# Registro central de PP2

Padrón de usuarios común a todos los proyectos de **Prácticas Profesionalizantes 2** — ISFT N°177.

Cada proyecto de la materia se da de alta como una *aplicación* con su API key y le pega a `/api/registro/*` en vez de manejar su propia tabla de usuarios con contraseñas.

**La idea en tres líneas:**

1. Una persona = una identidad en toda la materia (`reg_usuarios`), identificada por su email y su `uid`.
2. Esa identidad se **vincula** a cada proyecto donde se registra (`reg_registros`).
3. Las contraseñas viven **solo acá**. Ningún proyecto las guarda ni las valida.

Si alguien ya se registró en el proyecto de otro grupo y después se registra en el tuyo, no se crea una cuenta nueva: se suma el vínculo, usando la contraseña que esa persona ya tenía.

## Stack

- Next.js 14 (App Router, Route Handlers) + TypeScript
- Prisma ORM
- MySQL 8.0
- bcryptjs (contraseñas y API keys)
- Docker (`web` + `mysql`)

## Levantarlo

```bash
cp .env.example .env
npm install
docker compose up -d mysql
npx prisma migrate deploy      # crea las 5 tablas reg_*
npm run dev
```

O todo con Docker:

```bash
cp .env.example .env
docker compose up --build
# en otra terminal, la primera vez:
docker compose exec web npx prisma migrate deploy
```

Queda escuchando en `http://localhost:3000`. La raíz muestra la referencia rápida de endpoints.

## Dar de alta un proyecto

La API key se muestra **una sola vez**: en la base queda solo su hash bcrypt.

```bash
npm run registro:app -- "Gestión de Turnos" --responsable="Grupo 3" --email=grupo3@isft177.edu.ar
npm run registro:app -- --listar
npm run registro:app -- --regenerar=gestion-de-turnos   # si la perdieron
npm run registro:app -- --baja=gestion-de-turnos
```

Después, cada grupo prueba su key con:

```bash
curl -H "X-API-Key: pp2_..." http://localhost:3000/api/registro/salud
```

## Endpoints

Todos piden `X-API-Key`. Los de sesión, además, `Authorization: Bearer <token>`.

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/api/registro/salud` | Verificar que la API key funciona |
| `POST` | `/api/registro/usuarios` | Registrar un usuario (crea la identidad o la vincula si ya existía) |
| `GET` | `/api/registro/usuarios` | Listar los usuarios de tu aplicación (paginado, con búsqueda) |
| `GET` | `/api/registro/usuarios/{uid}` | Datos de un usuario de tu aplicación |
| `PATCH` | `/api/registro/usuarios/{uid}` | Editar el vínculo: `id_externo`, `rol_externo`, `datos_extra`, `estado` |
| `POST` | `/api/registro/login` | Verificar credenciales y obtener un token de sesión |
| `GET` | `/api/registro/sesion` | Saber a quién corresponde un token |
| `PATCH` | `/api/registro/sesion` | El usuario edita sus datos o cambia su contraseña |
| `POST` | `/api/registro/logout` | Cerrar la sesión |

Contrato completo, códigos de error y cliente JS listo para pegar en cualquier proyecto: [`docs/api-registro-central.md`](docs/api-registro-central.md).

Respuestas siempre con el mismo sobre:

```jsonc
{ "ok": true,  "datos": { } }
{ "ok": false, "error": { "codigo": "EMAIL_EN_USO", "mensaje": "..." } }
```

Del error mirá siempre el **`codigo`**; el `mensaje` puede cambiar de redacción.

## Modelo de datos

Cinco tablas, descritas en [`docs/modelo-datos.md`](docs/modelo-datos.md). Fuente de verdad: [`prisma/schema.prisma`](prisma/schema.prisma).

| Tabla | Para qué |
|---|---|
| `reg_aplicaciones` | Un proyecto de PP2 por fila, con su API key hasheada |
| `reg_usuarios` | La identidad: `uid` público, email único, contraseña |
| `reg_registros` | El vínculo usuario ↔ proyecto, con lo propio de cada proyecto |
| `reg_tokens` | Sesiones activas (se guarda el SHA-256 del token) |
| `reg_eventos` | Auditoría: altas, logins, fallos, API keys inválidas |

## Verificar los cambios

```bash
npm run verificar    # tsc --noEmit + pruebas que no necesitan base de datos
npm run build
```

`npm run verificar` cubre formato y validación de API keys, hasheo de tokens, reglas de los campos y límites de uso. El flujo completo (alta, login, sesión) se prueba contra MySQL con los `curl` de la documentación.

## Decisiones y límites

- **Contraseñas**: bcrypt, 10 rondas. Máximo 72 bytes (límite del algoritmo). Nunca salen del registro.
- **API keys**: formato `pp2_<prefijo>_<secreto>`. El prefijo va en claro e indexado para ubicar la fila; la key completa se guarda hasheada con bcrypt.
- **Tokens de sesión**: opacos, 32 bytes al azar, guardados como SHA-256. Duran 24 h. Son opacos a propósito: ningún grupo necesita saber validar un JWT, solo preguntar por `GET /sesion`.
- **Aislamiento**: cada aplicación ve únicamente sus propios registros y sesiones. Un token emitido para un proyecto no sirve en otro. Nadie puede averiguar en qué otros proyectos está registrada una persona.
- **Límite de uso**: 60 pedidos por minuto por API key + IP, y bloqueo de 15 minutos tras 8 logins fallidos con el mismo email. Se lleva en memoria del proceso: con una sola instancia alcanza; si algún día se escala a varias, hay que mudarlo a Redis.
- **Auditoría**: todo queda en `reg_eventos`. Es el primer lugar donde mirar cuando un grupo dice "no me anda".

Falta: verificación de email (`reg_usuarios.email_verificado` queda en `false`) y un panel web para administrar las aplicaciones sin usar el script.
