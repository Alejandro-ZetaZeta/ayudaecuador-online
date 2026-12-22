-- ============================================================================
-- ayudaecuador.online — Esquema SQL Completo Fase 1
-- (MVP Core + IA + Integraciones Externas + Medios Oficiales por Capas + RSS)
-- Motor: MariaDB 10.6+ (InnoDB, UTF8MB4)
-- Zona horaria operativa por conexión: SET time_zone = '-05:00' (America/Guayaquil)
-- Aislamiento: NO incluye tablas de Fase 2 (módulo de desaparecidos).
-- ============================================================================

SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;
SET time_zone = '-05:00';
SET FOREIGN_KEY_CHECKS = 0;

-- ----------------------------------------------------------------------------
-- 1. Catálogo Geográfico de Ecuador (Provincias y Cantones)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `provinces` (
  `id` SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `code` VARCHAR(4) NOT NULL,
  `name` VARCHAR(80) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_provinces_code` (`code`),
  UNIQUE KEY `uq_provinces_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `cantons` (
  `id` SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `province_id` SMALLINT UNSIGNED NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cantons_prov_name` (`province_id`, `name`),
  KEY `idx_cantons_province` (`province_id`),
  CONSTRAINT `fk_cantons_province`
    FOREIGN KEY (`province_id`) REFERENCES `provinces` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 2. Usuarios y RBAC por Capas
-- Roles: super_admin, official_media, center_admin, coordinator, reporter
-- Capas para official_media: nacional | provincial | cantonal
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `center_id` BIGINT UNSIGNED NULL COMMENT 'Obligatorio para center_admin, coordinator y reporter',
  `organization_name` VARCHAR(160) NULL COMMENT 'Institución o medio oficial (ej. ECU 911, GAD, Radio)',
  `full_name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(190) NOT NULL,
  `phone` VARCHAR(30) NULL,
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'password_hash(..., PASSWORD_ARGON2ID)',
  `role` ENUM('super_admin', 'official_media', 'center_admin', 'coordinator', 'reporter') NOT NULL,
  `media_tier` ENUM('nacional', 'provincial', 'cantonal') NULL COMMENT 'Capa de privilegios para official_media',
  `scope_province_id` SMALLINT UNSIGNED NULL COMMENT 'Jurisdicción provincial si media_tier = provincial/cantonal',
  `scope_canton_id` SMALLINT UNSIGNED NULL COMMENT 'Jurisdicción cantonal si media_tier = cantonal',
  `status` ENUM('pending_activation', 'active', 'suspended') NOT NULL DEFAULT 'active',
  `must_change_password` TINYINT(1) NOT NULL DEFAULT 0,
  `last_login_at` DATETIME NULL,
  `created_by` BIGINT UNSIGNED NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_email` (`email`),
  KEY `idx_users_center_role_status` (`center_id`, `role`, `status`),
  KEY `idx_users_media_tier` (`role`, `media_tier`, `scope_province_id`, `scope_canton_id`),
  KEY `idx_users_created_by` (`created_by`),
  CONSTRAINT `fk_users_scope_province`
    FOREIGN KEY (`scope_province_id`) REFERENCES `provinces` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_users_scope_canton`
    FOREIGN KEY (`scope_canton_id`) REFERENCES `cantons` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 3. Centros de Acopio y Ayuda Humanitaria
-- Principio innegociable: El portal público SOLO consulta verification_status = 'verified'
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `centers` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `uuid` CHAR(36) NOT NULL,
  `slug` VARCHAR(160) NOT NULL,
  `short_url` VARCHAR(255) NULL COMMENT 'Enlace corto dinámico en redir.page (66qrcode)',
  `redir_link_id` VARCHAR(64) NULL COMMENT 'ID de enlace en redir.page para actualización/analítica',
  `qr_image_url` VARCHAR(255) NULL COMMENT 'URL del QR dinámico generado en redir.page',
  `qr_updated_at` DATETIME NULL,
  `name` VARCHAR(180) NOT NULL,
  `entity_type` ENUM(
    'ong',
    'iglesia',
    'municipio',
    'universidad',
    'empresa_privada',
    'colectivo_ciudadano',
    'otro'
  ) NOT NULL,
  `ruc_or_id` VARCHAR(20) NOT NULL,
  `representative_name` VARCHAR(150) NOT NULL,
  `representative_email` VARCHAR(190) NOT NULL,
  `representative_phone` VARCHAR(30) NOT NULL,
  `public_contact_phone` VARCHAR(30) NULL,
  `province_id` SMALLINT UNSIGNED NOT NULL,
  `canton_id` SMALLINT UNSIGNED NOT NULL,
  `address_line` VARCHAR(255) NOT NULL,
  `reference_notes` VARCHAR(255) NULL,
  `latitude` DECIMAL(10, 7) NOT NULL,
  `longitude` DECIMAL(10, 7) NOT NULL,
  `operating_hours` VARCHAR(255) NULL,
  `verification_status` ENUM('pending', 'needs_info', 'verified', 'rejected') NOT NULL DEFAULT 'pending',
  `operational_status` ENUM('activo', 'saturado', 'cerrado_temporal') NOT NULL DEFAULT 'activo',
  `support_document_path` VARCHAR(255) NOT NULL,
  `support_document_mime` VARCHAR(80) NOT NULL,
  `submitted_ip_hash` CHAR(64) NULL,
  `validated_by` BIGINT UNSIGNED NULL,
  `validated_at` DATETIME NULL,
  `validation_notes` TEXT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_centers_uuid` (`uuid`),
  UNIQUE KEY `uq_centers_slug` (`slug`),
  KEY `idx_centers_public_filter` (`verification_status`, `operational_status`, `province_id`, `canton_id`),
  KEY `idx_centers_geo` (`verification_status`, `latitude`, `longitude`),
  KEY `idx_centers_ruc` (`ruc_or_id`),
  KEY `idx_centers_validated_by` (`validated_by`),
  CONSTRAINT `fk_centers_province`
    FOREIGN KEY (`province_id`) REFERENCES `provinces` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_centers_canton`
    FOREIGN KEY (`canton_id`) REFERENCES `cantons` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_centers_validated_by`
    FOREIGN KEY (`validated_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `users`
  ADD CONSTRAINT `fk_users_center`
    FOREIGN KEY (`center_id`) REFERENCES `centers` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT `fk_users_created_by`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE;

-- ----------------------------------------------------------------------------
-- 4. Necesidades y Actualizaciones de Centros
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `center_needs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `center_id` BIGINT UNSIGNED NOT NULL,
  `category` ENUM('agua', 'alimentos', 'medicina', 'ropa', 'voluntarios', 'logistica') NOT NULL,
  `item_name` VARCHAR(120) NOT NULL,
  `description` VARCHAR(255) NULL,
  `urgency` ENUM('critica', 'alta', 'media', 'cubierta') NOT NULL DEFAULT 'media',
  `quantity_needed` VARCHAR(80) NULL,
  `stock_notes` VARCHAR(160) NULL,
  `updated_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_needs_center_urgency` (`center_id`, `urgency`, `category`),
  KEY `idx_needs_cat_urgency` (`category`, `urgency`),
  KEY `idx_needs_updated_by` (`updated_by`),
  CONSTRAINT `fk_needs_center`
    FOREIGN KEY (`center_id`) REFERENCES `centers` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_needs_updated_by`
    FOREIGN KEY (`updated_by`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `center_updates` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `center_id` BIGINT UNSIGNED NOT NULL,
  `author_id` BIGINT UNSIGNED NOT NULL,
  `update_type` ENUM('recepcion', 'entrega', 'aviso_operativo') NOT NULL DEFAULT 'recepcion',
  `message` VARCHAR(500) NOT NULL,
  `photo_path` VARCHAR(255) NULL,
  `is_visible` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_updates_center_visible` (`center_id`, `is_visible`, `created_at`),
  KEY `idx_updates_author` (`author_id`),
  CONSTRAINT `fk_updates_center`
    FOREIGN KEY (`center_id`) REFERENCES `centers` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_updates_author`
    FOREIGN KEY (`author_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 5. Fuentes RSS Verificadas y Reportes Ciudadanos / Enlaces RSS Aportados
-- Regla: Todo enlace RSS o reporte ciudadano pasa revisión antes de publicarse
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `rss_sources` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `owner_user_id` BIGINT UNSIGNED NULL COMMENT 'Usuario official_media o NULL si fue sugerido por ciudadanía',
  `organization_name` VARCHAR(160) NOT NULL,
  `feed_url` VARCHAR(500) NOT NULL COMMENT 'Solo HTTPS público validado contra SSRF',
  `trust_tier` ENUM('oficial_nacional', 'oficial_provincial', 'oficial_cantonal', 'comunitario_verificado') NOT NULL DEFAULT 'comunitario_verificado',
  `province_id` SMALLINT UNSIGNED NULL,
  `canton_id` SMALLINT UNSIGNED NULL,
  `status` ENUM('pending', 'active', 'paused', 'rejected') NOT NULL DEFAULT 'pending',
  `poll_interval_sec` SMALLINT UNSIGNED NOT NULL DEFAULT 300,
  `last_fetched_at` DATETIME NULL,
  `etag` VARCHAR(160) NULL,
  `last_modified` VARCHAR(160) NULL,
  `last_error` VARCHAR(255) NULL,
  `verified_by` BIGINT UNSIGNED NULL,
  `verified_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_rss_feed_url` (`feed_url`),
  KEY `idx_rss_status_tier` (`status`, `trust_tier`, `province_id`),
  CONSTRAINT `fk_rss_owner`
    FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_rss_province`
    FOREIGN KEY (`province_id`) REFERENCES `provinces` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_rss_canton`
    FOREIGN KEY (`canton_id`) REFERENCES `cantons` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_rss_verified_by`
    FOREIGN KEY (`verified_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `citizen_reports` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `uuid` CHAR(36) NOT NULL,
  `rss_source_id` BIGINT UNSIGNED NULL COMMENT 'Presente si proviene de ingesta RSS verificada',
  `reporter_name` VARCHAR(120) NULL,
  `reporter_contact` VARCHAR(120) NULL COMMENT 'Uso interno de verificación; nunca público',
  `province_id` SMALLINT UNSIGNED NULL,
  `canton_id` SMALLINT UNSIGNED NULL,
  `source_url` VARCHAR(500) NULL COMMENT 'Link o feed RSS aportado por quien reporta',
  `title` VARCHAR(200) NOT NULL,
  `summary` TEXT NOT NULL,
  `latitude` DECIMAL(10, 7) NULL,
  `longitude` DECIMAL(10, 7) NULL,
  `ai_classification_json` LONGTEXT NULL CHECK (`ai_classification_json` IS NULL OR JSON_VALID(`ai_classification_json`)),
  `verification_status` ENUM('pending_review', 'verified_published', 'linked_to_center', 'rejected') NOT NULL DEFAULT 'pending_review',
  `linked_center_id` BIGINT UNSIGNED NULL,
  `reviewed_by` BIGINT UNSIGNED NULL,
  `reviewed_at` DATETIME NULL,
  `review_notes` TEXT NULL,
  `submitted_ip_hash` CHAR(64) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_citizen_reports_uuid` (`uuid`),
  KEY `idx_reports_status_geo` (`verification_status`, `province_id`, `canton_id`, `created_at`),
  KEY `idx_reports_rss` (`rss_source_id`),
  CONSTRAINT `fk_reports_rss`
    FOREIGN KEY (`rss_source_id`) REFERENCES `rss_sources` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_reports_province`
    FOREIGN KEY (`province_id`) REFERENCES `provinces` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_reports_canton`
    FOREIGN KEY (`canton_id`) REFERENCES `cantons` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_reports_center`
    FOREIGN KEY (`linked_center_id`) REFERENCES `centers` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_reports_reviewer`
    FOREIGN KEY (`reviewed_by`) REFERENCES `users` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 6. Boletines de Medios Oficiales por Capa (Nacional, Provincial, Cantonal)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `official_bulletins` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `author_user_id` BIGINT UNSIGNED NOT NULL,
  `media_tier` ENUM('nacional', 'provincial', 'cantonal') NOT NULL,
  `province_id` SMALLINT UNSIGNED NULL,
  `canton_id` SMALLINT UNSIGNED NULL,
  `title` VARCHAR(200) NOT NULL,
  `body` TEXT NOT NULL,
  `source_reference_url` VARCHAR(500) NULL,
  `severity` ENUM('informativo', 'alerta', 'urgente') NOT NULL DEFAULT 'informativo',
  `is_published` TINYINT(1) NOT NULL DEFAULT 1,
  `published_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_bulletins_tier_geo` (`is_published`, `media_tier`, `province_id`, `canton_id`, `published_at`),
  CONSTRAINT `fk_bulletins_author`
    FOREIGN KEY (`author_user_id`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `fk_bulletins_province`
    FOREIGN KEY (`province_id`) REFERENCES `provinces` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_bulletins_canton`
    FOREIGN KEY (`canton_id`) REFERENCES `cantons` (`id`)
    ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 7. Log Inmutable de Auditoría (Append-Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `actor_user_id` BIGINT UNSIGNED NULL,
  `actor_role` VARCHAR(30) NOT NULL,
  `action` VARCHAR(80) NOT NULL,
  `entity_type` VARCHAR(40) NOT NULL,
  `entity_id` BIGINT UNSIGNED NOT NULL,
  `center_id` BIGINT UNSIGNED NULL,
  `previous_state_json` LONGTEXT NULL CHECK (`previous_state_json` IS NULL OR JSON_VALID(`previous_state_json`)),
  `new_state_json` LONGTEXT NULL CHECK (`new_state_json` IS NULL OR JSON_VALID(`new_state_json`)),
  `evidence_notes` TEXT NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_entity` (`entity_type`, `entity_id`, `created_at`),
  KEY `idx_audit_center` (`center_id`, `created_at`),
  KEY `idx_audit_actor` (`actor_user_id`, `created_at`),
  KEY `idx_audit_action` (`action`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER $$

CREATE TRIGGER `trg_audit_logs_no_update`
BEFORE UPDATE ON `audit_logs`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'audit_logs is immutable: UPDATE operations are prohibited.';
END$$

CREATE TRIGGER `trg_audit_logs_no_delete`
BEFORE DELETE ON `audit_logs`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000'
    SET MESSAGE_TEXT = 'audit_logs is immutable: DELETE operations are prohibited.';
END$$

DELIMITER ;

-- ----------------------------------------------------------------------------
-- 8. Sesiones y Rate Limiting (Respaldo de Redis / APCu)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `app_sessions` (
  `id` VARCHAR(128) NOT NULL,
  `user_id` BIGINT UNSIGNED NULL,
  `ip_address` VARCHAR(45) NULL,
  `user_agent` VARCHAR(255) NULL,
  `payload` MEDIUMBLOB NOT NULL,
  `last_activity` INT UNSIGNED NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_sessions_user` (`user_id`),
  KEY `idx_sessions_activity` (`last_activity`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `rate_limits` (
  `rate_key` VARCHAR(128) NOT NULL,
  `attempts` INT UNSIGNED NOT NULL DEFAULT 1,
  `window_started_at` DATETIME NOT NULL,
  `blocked_until` DATETIME NULL,
  PRIMARY KEY (`rate_key`),
  KEY `idx_rate_limits_window` (`window_started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 9. Integraciones Externas: API Keys (Partner API v1) y Webhooks HMAC-SHA256
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `api_clients` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `center_id` BIGINT UNSIGNED NULL,
  `organization_name` VARCHAR(150) NOT NULL,
  `key_prefix` CHAR(12) NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `scopes_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`scopes_json`)),
  `rate_limit_per_min` SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  `status` ENUM('active', 'revoked') NOT NULL DEFAULT 'active',
  `last_used_at` DATETIME NULL,
  `created_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_api_clients_token_hash` (`token_hash`),
  KEY `idx_api_clients_center_status` (`center_id`, `status`),
  CONSTRAINT `fk_api_clients_center`
    FOREIGN KEY (`center_id`) REFERENCES `centers` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_api_clients_creator`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `webhooks` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `center_id` BIGINT UNSIGNED NULL,
  `organization_name` VARCHAR(150) NOT NULL,
  `target_url` VARCHAR(500) NOT NULL,
  `hmac_secret` VARCHAR(128) NOT NULL,
  `events_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`events_json`)),
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_by` BIGINT UNSIGNED NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_webhooks_center_active` (`center_id`, `is_active`),
  CONSTRAINT `fk_webhooks_center`
    FOREIGN KEY (`center_id`) REFERENCES `centers` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_webhooks_creator`
    FOREIGN KEY (`created_by`) REFERENCES `users` (`id`)
    ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `webhook_deliveries` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `webhook_id` BIGINT UNSIGNED NOT NULL,
  `event_name` VARCHAR(80) NOT NULL,
  `payload_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`payload_json`)),
  `status` ENUM('pending', 'delivered', 'failed', 'dead') NOT NULL DEFAULT 'pending',
  `attempts` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `http_status` SMALLINT UNSIGNED NULL,
  `next_retry_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_error` VARCHAR(255) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_webhook_deliveries_queue` (`status`, `next_retry_at`),
  KEY `idx_webhook_deliveries_webhook` (`webhook_id`, `created_at`),
  CONSTRAINT `fk_deliveries_webhook`
    FOREIGN KEY (`webhook_id`) REFERENCES `webhooks` (`id`)
    ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ----------------------------------------------------------------------------
-- 10. Trazabilidad de Asistencia IA
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `ai_triage_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `center_id` BIGINT UNSIGNED NULL,
  `actor_user_id` BIGINT UNSIGNED NULL,
  `task_type` ENUM('entity_triage', 'needs_extraction', 'citizen_match', 'report_rss_classification') NOT NULL,
  `model_name` VARCHAR(64) NOT NULL,
  `input_hash` CHAR(64) NOT NULL,
  `output_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`output_json`)),
  `latency_ms` INT UNSIGNED NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_ai_logs_center_task` (`center_id`, `task_type`, `created_at`),
  KEY `idx_ai_logs_actor` (`actor_user_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
