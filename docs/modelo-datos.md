# Modelo de datos — Registro central de PP2

Padrón de usuarios compartido por todos los proyectos de Prácticas Profesionalizantes 2. Las tablas llevan prefijo `reg_` para poder convivir con las de otro sistema si algún día este servicio comparte base con un proyecto. Fuente de verdad: [`prisma/schema.prisma`](../prisma/schema.prisma). Migración: `20260812000000_init`. Contrato de la API: [`api-registro-central.md`](api-registro-central.md).

**Regla del modelo**: una persona es **una sola identidad** en todo PP2 (`reg_usuarios`, identificada por email), y se **vincula** a cada proyecto donde se registra (`reg_registros`). Las contraseñas viven únicamente acá; ningún proyecto guarda hashes.

## Diagrama entidad-relación

```mermaid
erDiagram
    REG_USUARIOS ||--o{ REG_REGISTROS : "se registra en"
    REG_APLICACIONES ||--o{ REG_REGISTROS : "recibe alta de"
    REG_USUARIOS ||--o{ REG_TOKENS : "abre sesión"
    REG_APLICACIONES ||--o{ REG_TOKENS : "emite"
    REG_APLICACIONES ||--o{ REG_EVENTOS : "genera (opcional)"
    REG_USUARIOS ||--o{ REG_EVENTOS : "protagoniza (opcional)"

    REG_APLICACIONES {
        int id PK
        varchar nombre
        varchar slug UK
        varchar api_key_prefix UK
        varchar api_key_hash
        varchar responsable
        varchar email_contacto
        boolean activo
        datetime created_at
        datetime updated_at
    }

    REG_USUARIOS {
        int id PK
        varchar uid UK
        varchar email UK
        varchar nombre
        varchar apellido
        varchar password_hash
        varchar telefono
        varchar documento UK
        boolean email_verificado
        boolean activo
        datetime created_at
        datetime updated_at
    }

    REG_REGISTROS {
        int id PK
        int usuario_id FK
        int aplicacion_id FK
        varchar id_externo
        varchar rol_externo
        json datos_extra
        enum estado
        datetime created_at
        datetime updated_at
    }

    REG_TOKENS {
        int id PK
        char token_hash UK
        int usuario_id FK
        int aplicacion_id FK
        datetime expira_en
        datetime revocado_en
        varchar ip
        varchar user_agent
        datetime created_at
    }

    REG_EVENTOS {
        int id PK
        int aplicacion_id FK
        int usuario_id FK
        enum accion
        varchar email
        boolean exito
        varchar ip
        varchar user_agent
        varchar detalle
        datetime created_at
    }
```

## Decisiones del modelo

1. **Identidad única, vínculos múltiples** — la persona existe una sola vez (`reg_usuarios`, clave natural: email) y se vincula a cada proyecto donde se registra (`reg_registros`). Si ya se registró en el proyecto de otro grupo, no se duplica la cuenta ni la contraseña: se suma una fila de vínculo.
2. **`UNIQUE(usuario_id, aplicacion_id)`** — es el constraint que sostiene todo el diseño: una persona, un alta por proyecto.
3. **Lo propio de cada proyecto vive en el vínculo, no en la identidad** — `rol_externo`, `id_externo`, `datos_extra` y `estado` son de `reg_registros`. El registro central no conoce los roles de cada proyecto ni los interpreta, y suspender a alguien en un proyecto no lo afecta en los demás.
4. **Secretos hasheados, nunca en claro** — `api_key_hash` (bcrypt) y `token_hash` (SHA-256). El `api_key_prefix` existe solo para poder ubicar la fila por índice único en vez de correr bcrypt contra todas las aplicaciones.
5. **`reg_eventos` con FK opcionales y `ON DELETE SET NULL`** — la auditoría tiene que poder registrar un intento con API key inválida (sin aplicación) o un login de un email inexistente (sin usuario), y sobrevivir al borrado de cualquiera de los dos.

## reg_aplicaciones

Cada proyecto de PP2 que consume la API.

| Campo | Tipo | Null | Descripción |
|---|---|---|---|
| id | INT PK AI | No | |
| nombre | VARCHAR(120) | No | Nombre del proyecto |
| slug | VARCHAR(60) | No | Único. Identificador corto (`gestion-de-turnos`) |
| api_key_prefix | VARCHAR(16) | No | Único. 10 hex en claro: permite ubicar la fila por índice sin correr bcrypt contra todas |
| api_key_hash | VARCHAR(255) | No | bcrypt de la API key completa. La key en claro no se guarda nunca |
| responsable | VARCHAR(120) | Sí | Grupo o persona a cargo |
| email_contacto | VARCHAR(150) | Sí | A quién avisarle si algo falla |
| activo | BOOLEAN | No | Default true. Baja lógica: la key deja de funcionar |
| created_at / updated_at | DATETIME | No | |

**Relaciones**: 1:N con `reg_registros`, `reg_tokens`, `reg_eventos`.

## reg_usuarios

Identidad única en todo PP2.

| Campo | Tipo | Null | Descripción |
|---|---|---|---|
| id | INT PK AI | No | Interno, nunca sale por la API |
| uid | VARCHAR(36) | No | Único. UUID **público**: es lo que guardan los proyectos |
| email | VARCHAR(150) | No | Único. Identidad de la persona; se normaliza a minúsculas |
| nombre | VARCHAR(100) | No | |
| apellido | VARCHAR(100) | No | |
| password_hash | VARCHAR(255) | No | bcrypt, 10 rondas |
| telefono | VARCHAR(30) | Sí | |
| documento | VARCHAR(20) | Sí | Único si se carga (DNI) |
| email_verificado | BOOLEAN | No | Default false. Falta implementar el circuito de verificación |
| activo | BOOLEAN | No | Default true. Baja lógica en todo PP2 |
| created_at / updated_at | DATETIME | No | |

**Por qué `uid` además de `id`**: el id autoincremental filtra cuántos usuarios hay y es adivinable; el `uid` es el identificador estable que cada proyecto guarda en su propia base.

## reg_registros

Alta de un usuario en un proyecto (N:M entre `reg_usuarios` y `reg_aplicaciones`).

| Campo | Tipo | Null | Descripción |
|---|---|---|---|
| id | INT PK AI | No | |
| usuario_id | INT FK → reg_usuarios.id | No | ON DELETE CASCADE |
| aplicacion_id | INT FK → reg_aplicaciones.id | No | ON DELETE CASCADE |
| id_externo | VARCHAR(64) | Sí | El id que ese usuario tiene en la base del proyecto |
| rol_externo | VARCHAR(50) | Sí | Rol propio del proyecto. El registro central no lo interpreta |
| datos_extra | JSON | Sí | Campo libre del proyecto (≤2000 caracteres serializado) |
| estado | ENUM(ACTIVO,SUSPENDIDO,BAJA) | No | Default ACTIVO. Suspender acá **no** afecta los demás proyectos |
| created_at / updated_at | DATETIME | No | |

**Constraints**: `UNIQUE(usuario_id, aplicacion_id)` — una persona se registra una sola vez por proyecto — y `UNIQUE(aplicacion_id, id_externo)` — el id externo no se repite dentro de un mismo proyecto (MySQL admite varios NULL, así que es opcional).

## reg_tokens

Sesiones emitidas por `POST /api/registro/login`.

| Campo | Tipo | Null | Descripción |
|---|---|---|---|
| id | INT PK AI | No | |
| token_hash | CHAR(64) | No | Único. SHA-256 del token. El token en claro no se guarda |
| usuario_id | INT FK → reg_usuarios.id | No | ON DELETE CASCADE |
| aplicacion_id | INT FK → reg_aplicaciones.id | No | ON DELETE CASCADE. Un token vale solo en la app que lo emitió |
| expira_en | DATETIME | No | 24 h por defecto (`REGISTRO_TOKEN_TTL_HORAS`) |
| revocado_en | DATETIME | Sí | Logout o cambio de contraseña |
| ip / user_agent | VARCHAR(45) / VARCHAR(255) | Sí | Informativos, para auditoría |
| created_at | DATETIME | No | |

**Por qué SHA-256 y no bcrypt**: el token ya tiene 256 bits de entropía (no es una contraseña adivinable) y se valida en cada pedido; un hash lento sería costo sin ganancia. Con la base en la mano igual no se puede armar una sesión ajena.

## reg_eventos

Auditoría de todo lo que entra por la API.

| Campo | Tipo | Null | Descripción |
|---|---|---|---|
| id | INT PK AI | No | |
| aplicacion_id | INT FK → reg_aplicaciones.id | Sí | ON DELETE SET NULL. Null si la key era inválida |
| usuario_id | INT FK → reg_usuarios.id | Sí | ON DELETE SET NULL |
| accion | ENUM(...) | No | ALTA_USUARIO, ALTA_VINCULADA, LOGIN_OK, LOGIN_FALLIDO, LOGOUT, CONSULTA, ACTUALIZACION, API_KEY_INVALIDA, LIMITE_EXCEDIDO |
| email | VARCHAR(150) | Sí | Se guarda aparte porque en un login fallido puede no haber usuario |
| exito | BOOLEAN | No | Default true |
| ip / user_agent | VARCHAR(45) / VARCHAR(255) | Sí | |
| detalle | VARCHAR(255) | Sí | Texto libre ("contraseña incorrecta", "aplicación dada de baja") |
| created_at | DATETIME | No | Indexado, para consultar por rango |

**Nota**: si el insert de auditoría falla, se loguea por consola y la operación principal sigue. La auditoría nunca voltea un registro o un login válido.

## Constraints y política de borrado

| Tabla | Constraint |
|---|---|
| reg_aplicaciones | `UNIQUE(slug)`, `UNIQUE(api_key_prefix)` |
| reg_usuarios | `UNIQUE(uid)`, `UNIQUE(email)`, `UNIQUE(documento)` |
| reg_registros | `UNIQUE(usuario_id, aplicacion_id)`, `UNIQUE(aplicacion_id, id_externo)` |
| reg_tokens | `UNIQUE(token_hash)` |

- **CASCADE**: borrar una aplicación o un usuario se lleva sus registros y sus tokens (son datos que no tienen sentido sin el padre). En la práctica no se borra: se usa `activo` / `estado`.
- **SET NULL**: `reg_eventos` conserva el rastro aunque después se borre la aplicación o el usuario involucrado.
