-- ayudaecuador.online — Subnodo Auxiliar Semi-Offline (MariaDB 10.6 / cPanel 2 GB RAM, 30 Entry Processes)
-- Diseñado para InnoDB compacto, índices selectivos y sin bloqueos largos ni cron pesados.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS federated_entities (
  entity_key        VARCHAR(128) NOT NULL,
  entity_type       ENUM('center','incident','identity','custody_lot','alert') NOT NULL,
  entity_id         VARCHAR(80)  NOT NULL,
  current_state     VARCHAR(48)  NOT NULL,
  is_terminal       TINYINT(1)   NOT NULL DEFAULT 0,
  hlc_wall_ms       BIGINT       NOT NULL,
  hlc_logical       INT UNSIGNED NOT NULL DEFAULT 0,
  hlc_node_id       VARCHAR(48)  NOT NULL,
  last_actor_role   VARCHAR(32)  NOT NULL,
  last_origin_layer VARCHAR(24)  NOT NULL,
  updated_at_ec     VARCHAR(32)  NOT NULL,
  PRIMARY KEY (entity_key),
  KEY idx_type_state (entity_type, current_state),
  KEY idx_hlc (hlc_wall_ms, hlc_logical)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS sync_outbox_deltas (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  event_id          VARCHAR(64)     NOT NULL,
  idempotency_key   VARCHAR(96)     NOT NULL,
  entity_type       ENUM('center','incident','identity','custody_lot','alert') NOT NULL,
  entity_id         VARCHAR(80)     NOT NULL,
  prev_state        VARCHAR(48)     NOT NULL,
  next_state        VARCHAR(48)     NOT NULL,
  hlc_wall_ms       BIGINT          NOT NULL,
  hlc_logical       INT UNSIGNED    NOT NULL DEFAULT 0,
  origin_node_id    VARCHAR(48)     NOT NULL,
  actor_did         VARCHAR(128)    NOT NULL,
  actor_role        VARCHAR(32)     NOT NULL,
  reason            VARCHAR(180)    NOT NULL,
  payload_hash      CHAR(64)        NOT NULL,
  sync_status       ENUM('pending','synced','quarantined','rejected') NOT NULL DEFAULT 'pending',
  attempts          TINYINT UNSIGNED NOT NULL DEFAULT 0,
  next_retry_at     DATETIME        NULL,
  created_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_idempotency (idempotency_key),
  KEY idx_pending (sync_status, next_retry_at, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS custody_receipts (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  lot_id            VARCHAR(32)     NOT NULL,
  seq               INT UNSIGNED    NOT NULL,
  status            VARCHAR(32)     NOT NULL,
  prev_hash         VARCHAR(64)     NOT NULL,
  receipt_hash      CHAR(64)        NOT NULL,
  signature_hmac    CHAR(64)        NOT NULL,
  actor_role        VARCHAR(32)     NOT NULL,
  actor_id          VARCHAR(64)     NOT NULL,
  location_label    VARCHAR(100)    NOT NULL,
  recorded_at_ec    VARCHAR(32)     NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_lot_seq (lot_id, seq),
  KEY idx_hash (receipt_hash)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS mediated_messages (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  thread_folio      VARCHAR(24)     NOT NULL,
  sender_id_hash    CHAR(64)        NOT NULL,
  sender_role       VARCHAR(32)     NOT NULL,
  target_slug       VARCHAR(90)     NOT NULL,
  body              VARCHAR(1200)   NOT NULL,
  status            ENUM('activo','denunciado','bloqueado') NOT NULL DEFAULT 'activo',
  created_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_thread (thread_folio, id),
  KEY idx_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;

CREATE TABLE IF NOT EXISTS abuse_audit_log (
  id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_hash        CHAR(64)        NOT NULL,
  action            VARCHAR(48)     NOT NULL,
  target_ref        VARCHAR(96)     NOT NULL,
  severity          ENUM('baja','media','alta') NOT NULL DEFAULT 'media',
  detail            VARCHAR(240)    NOT NULL,
  created_at        DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci ROW_FORMAT=DYNAMIC;
