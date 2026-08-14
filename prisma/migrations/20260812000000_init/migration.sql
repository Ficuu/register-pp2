-- Registro central de PP2: padron de usuarios compartido por todos los
-- proyectos de la materia. Ver docs/modelo-datos.md.

-- CreateTable
CREATE TABLE `reg_aplicaciones` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `nombre` VARCHAR(120) NOT NULL,
    `slug` VARCHAR(60) NOT NULL,
    `api_key_prefix` VARCHAR(16) NOT NULL,
    `api_key_hash` VARCHAR(255) NOT NULL,
    `responsable` VARCHAR(120) NULL,
    `email_contacto` VARCHAR(150) NULL,
    `activo` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reg_aplicaciones_slug_key`(`slug`),
    UNIQUE INDEX `reg_aplicaciones_api_key_prefix_key`(`api_key_prefix`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reg_usuarios` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `uid` VARCHAR(36) NOT NULL,
    `email` VARCHAR(150) NOT NULL,
    `nombre` VARCHAR(100) NOT NULL,
    `apellido` VARCHAR(100) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `telefono` VARCHAR(30) NULL,
    `documento` VARCHAR(20) NULL,
    `email_verificado` BOOLEAN NOT NULL DEFAULT false,
    `activo` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `reg_usuarios_uid_key`(`uid`),
    UNIQUE INDEX `reg_usuarios_email_key`(`email`),
    UNIQUE INDEX `reg_usuarios_documento_key`(`documento`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reg_registros` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `usuario_id` INTEGER NOT NULL,
    `aplicacion_id` INTEGER NOT NULL,
    `id_externo` VARCHAR(64) NULL,
    `rol_externo` VARCHAR(50) NULL,
    `datos_extra` JSON NULL,
    `estado` ENUM('ACTIVO', 'SUSPENDIDO', 'BAJA') NOT NULL DEFAULT 'ACTIVO',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `reg_registros_aplicacion_id_idx`(`aplicacion_id`),
    UNIQUE INDEX `reg_registros_usuario_id_aplicacion_id_key`(`usuario_id`, `aplicacion_id`),
    UNIQUE INDEX `reg_registros_aplicacion_id_id_externo_key`(`aplicacion_id`, `id_externo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reg_tokens` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `token_hash` CHAR(64) NOT NULL,
    `usuario_id` INTEGER NOT NULL,
    `aplicacion_id` INTEGER NOT NULL,
    `expira_en` DATETIME(3) NOT NULL,
    `revocado_en` DATETIME(3) NULL,
    `ip` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `reg_tokens_token_hash_key`(`token_hash`),
    INDEX `reg_tokens_usuario_id_idx`(`usuario_id`),
    INDEX `reg_tokens_aplicacion_id_idx`(`aplicacion_id`),
    INDEX `reg_tokens_expira_en_idx`(`expira_en`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `reg_eventos` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `aplicacion_id` INTEGER NULL,
    `usuario_id` INTEGER NULL,
    `accion` ENUM('ALTA_USUARIO', 'ALTA_VINCULADA', 'LOGIN_OK', 'LOGIN_FALLIDO', 'LOGOUT', 'CONSULTA', 'ACTUALIZACION', 'API_KEY_INVALIDA', 'LIMITE_EXCEDIDO') NOT NULL,
    `email` VARCHAR(150) NULL,
    `exito` BOOLEAN NOT NULL DEFAULT true,
    `ip` VARCHAR(45) NULL,
    `user_agent` VARCHAR(255) NULL,
    `detalle` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reg_eventos_aplicacion_id_idx`(`aplicacion_id`),
    INDEX `reg_eventos_usuario_id_idx`(`usuario_id`),
    INDEX `reg_eventos_created_at_idx`(`created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `reg_registros` ADD CONSTRAINT `reg_registros_usuario_id_fkey` FOREIGN KEY (`usuario_id`) REFERENCES `reg_usuarios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reg_registros` ADD CONSTRAINT `reg_registros_aplicacion_id_fkey` FOREIGN KEY (`aplicacion_id`) REFERENCES `reg_aplicaciones`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reg_tokens` ADD CONSTRAINT `reg_tokens_usuario_id_fkey` FOREIGN KEY (`usuario_id`) REFERENCES `reg_usuarios`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reg_tokens` ADD CONSTRAINT `reg_tokens_aplicacion_id_fkey` FOREIGN KEY (`aplicacion_id`) REFERENCES `reg_aplicaciones`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reg_eventos` ADD CONSTRAINT `reg_eventos_aplicacion_id_fkey` FOREIGN KEY (`aplicacion_id`) REFERENCES `reg_aplicaciones`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `reg_eventos` ADD CONSTRAINT `reg_eventos_usuario_id_fkey` FOREIGN KEY (`usuario_id`) REFERENCES `reg_usuarios`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

