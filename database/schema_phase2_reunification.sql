-- =============================================================================
-- ayudaecuador.online — Fase 2: Módulo Aislado de Reunificación (Personas y Mascotas)
-- Base de datos INDEPENDIENTE: ayudaec_phase2_reunification
-- REGLA DE ARQUITECTURA: NO compartir tablas ni llaves foráneas con Fase 1 (ayudaec_prod).
-- Motor: MariaDB 10.6+ / InnoDB / UTF8MB4 / Zona horaria: America/Guayaquil (-05:00)
-- Cumplimiento: LOPDP del Ecuador (Art. 7, 8, 21 — Datos sensibles y menores)
-- =============================================================================

CREATE DATABASE IF NOT EXISTS `ayudaec_phase2_reunification`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `ayudaec_phase2_reunification`;

SET time_zone = '-05:00';

-- -----------------------------------------------------------------------------
-- 1. Casos de Personas y Mascotas (Extraviados / Encontrados)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `reunification_cases` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `uuid` CHAR(36) NOT NULL UNIQUE,
  `case_code` VARCHAR(32) NOT NULL UNIQUE COMMENT 'Ej: REU-P-2026-0041 o REU-M-2026-0018',
  `subject_kind` ENUM('person', 'pet') NOT NULL,
  `direction` ENUM('missing', 'found') NOT NULL,

  -- Protección reforzada de menores de edad (LOPDP Art. 21)
  `is_minor` TINYINT(1) NOT NULL DEFAULT 0,
  `public_display_name` VARCHAR(120) NOT NULL COMMENT 'Iniciales o alias si es menor; nombre habitual si es adulto/mascota',
  `full_name_encrypted` VARBINARY(512) NULL COMMENT 'Cifrado AES-256-GCM en aplicación (jamás expuesto en feeds públicos)',
  `approximate_age` VARCHAR(40) NULL,
  `species_or_profile` VARCHAR(80) NOT NULL COMMENT 'Ej: Adulto, Menor, Perro mestizo, Gato doméstico',
  `physical_description` TEXT NOT NULL,
  `distinctive_marks` VARCHAR(255) NULL,
  `clothing_or_collar` VARCHAR(255) NULL,

  -- Ubicación aproximada (sin dirección domiciliaria exacta para menores)
  `province` VARCHAR(80) NOT NULL,
  `canton` VARCHAR(80) NOT NULL,
  `last_seen_zone` VARCHAR(160) NOT NULL,
  `last_seen_at` DATETIME NOT NULL,

  -- Contacto privado del reportante / custodio (cifrado AES-256)
  `reporter_name_encrypted` VARBINARY(512) NOT NULL,
  `reporter_contact_encrypted` VARBINARY(512) NOT NULL,
  `reporter_ip_hmac` CHAR(64) NOT NULL,

  -- Multimedia saneada (sin metadatos EXIF ni GPS incrustados)
  `photo_storage_key` VARCHAR(255) NULL COMMENT 'Almacenado en storage privado; servido por endpoint con control de acceso',
  `photo_public_mode` ENUM('visible', 'blurred_pending', 'hidden_minor') NOT NULL DEFAULT 'blurred_pending',
  `exif_stripped` TINYINT(1) NOT NULL DEFAULT 1,

  -- Consentimiento LOPDP obligatorio
  `lopdp_consent_version` VARCHAR(32) NOT NULL DEFAULT 'lopdp-ec-2026.1',
  `lopdp_consent_at` DATETIME NOT NULL,
  `guardian_authorization` TINYINT(1) NOT NULL DEFAULT 0 COMMENT 'Requerido = 1 cuando is_minor = 1',

  -- Ciclo de vida gobernado por verificación humana (Human-in-the-Loop)
  `status` ENUM('pending_review', 'active', 'potential_match', 'reunited', 'archived', 'rejected')
    NOT NULL DEFAULT 'pending_review',
  `reviewed_by_role` VARCHAR(40) NULL,
  `reviewed_by_ref` VARCHAR(80) NULL,
  `review_note` VARCHAR(500) NULL,
  `reviewed_at` DATETIME NULL,

  -- Retención y auto-anonimización (LOPDP)
  `expires_at` DATETIME NOT NULL COMMENT 'Fecha límite de retención activa (por defecto +60 días)',
  `anonymized_at` DATETIME NULL,

  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  INDEX `idx_reunif_search` (`status`, `subject_kind`, `direction`, `province`),
  INDEX `idx_reunif_expires` (`expires_at`, `anonymized_at`),
  INDEX `idx_reunif_minor` (`is_minor`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 2. Candidatos de Coincidencia sugeridos por IA (NUNCA confirmación automática)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `reunification_ai_matches` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `uuid` CHAR(36) NOT NULL UNIQUE,
  `source_case_id` BIGINT UNSIGNED NOT NULL,
  `candidate_case_id` BIGINT UNSIGNED NOT NULL,
  `subject_kind` ENUM('person', 'pet') NOT NULL,
  `model_alias` VARCHAR(60) NOT NULL DEFAULT 'gemini-helium',
  `affinity_band` ENUM('alta', 'media', 'baja') NOT NULL,
  `matching_signals_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`matching_signals_json`)),
  `divergences_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`divergences_json`)),
  `verification_checklist_json` LONGTEXT NOT NULL CHECK (JSON_VALID(`verification_checklist_json`)),
  `ai_rationale` TEXT NOT NULL,

  -- Compuerta humana obligatoria
  `human_status` ENUM('pending_human_review', 'confirmed_reunion', 'dismissed')
    NOT NULL DEFAULT 'pending_human_review',
  `human_reviewer_role` VARCHAR(40) NULL,
  `human_reviewer_note` VARCHAR(500) NULL,
  `human_reviewed_at` DATETIME NULL,

  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT `fk_match_source` FOREIGN KEY (`source_case_id`) REFERENCES `reunification_cases`(`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_match_candidate` FOREIGN KEY (`candidate_case_id`) REFERENCES `reunification_cases`(`id`) ON DELETE CASCADE,
  UNIQUE KEY `uk_match_pair` (`source_case_id`, `candidate_case_id`),
  INDEX `idx_match_human_status` (`human_status`, `affinity_band`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -----------------------------------------------------------------------------
-- 3. Bitácora Inmutable de Auditoría (Solo inserción)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `reunification_audit_logs` (
  `id` BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `case_id` BIGINT UNSIGNED NULL,
  `match_id` BIGINT UNSIGNED NULL,
  `actor_role` VARCHAR(40) NOT NULL,
  `actor_ref` VARCHAR(80) NOT NULL,
  `action` VARCHAR(80) NOT NULL,
  `details_sanitized` VARCHAR(500) NOT NULL COMMENT 'Sin PII, sin teléfonos ni nombres completos de menores',
  `ip_hmac` CHAR(64) NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

  INDEX `idx_audit_case` (`case_id`, `created_at`),
  INDEX `idx_audit_action` (`action`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER //
CREATE TRIGGER IF NOT EXISTS `trg_reunif_audit_no_update`
BEFORE UPDATE ON `reunification_audit_logs`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'reunification_audit_logs es inmutable (solo inserción).';
END//

CREATE TRIGGER IF NOT EXISTS `trg_reunif_audit_no_delete`
BEFORE DELETE ON `reunification_audit_logs`
FOR EACH ROW
BEGIN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'reunification_audit_logs es inmutable (solo inserción).';
END//
DELIMITER ;
