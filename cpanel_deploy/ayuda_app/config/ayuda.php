<?php

declare(strict_types=1);

return [
    'timezone' => env('APP_TIMEZONE', 'America/Guayaquil'),

    'public_cache' => [
        'centers_ttl_seconds' => 45,
        'locations_ttl_seconds' => 86400,
        'bulletins_ttl_seconds' => 60,
    ],

    'ecuador_bounds' => [
        'continental' => ['lat_min' => -5.1, 'lat_max' => 1.6, 'lng_min' => -81.2, 'lng_max' => -75.0],
        'galapagos' => ['lat_min' => -1.6, 'lat_max' => 0.8, 'lng_min' => -92.1, 'lng_max' => -89.0],
    ],

    'media_tiers' => ['nacional', 'provincial', 'cantonal'],

    'uploads' => [
        'private_docs_disk' => 'private_docs',
        'private_doc_max_kb' => 5120,
        'private_doc_mimes' => ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
        'public_photo_max_kb' => 4096,
        'public_photo_mimes' => ['image/jpeg', 'image/png', 'image/webp'],
    ],

    'ai' => [
        'gemini_api_key' => env('GEMINI_API_KEY', ''),
        'gemini_model' => env('GEMINI_MODEL', 'gemini-helium'),
        'timeout_seconds' => 15,
    ],

    'paquidermus' => [
        'base_url' => rtrim((string) env('PAQUIDERMUS_BASE_URL', ''), '/'),
        'namespace' => (string) env('PAQUIDERMUS_NAMESPACE', 'ayudaecuador'),
        'mcp_url' => rtrim((string) env('PAQUIDERMUS_MCP_URL', ''), '/'),
        'mcp_token' => (string) env('PAQUIDERMUS_MCP_TOKEN', ''),
        'read_token' => (string) env('PAQUIDERMUS_READ_TOKEN', ''),
        'timeout_seconds' => 6,
    ],

    'sri' => [
        'mcp_url' => rtrim((string) env('SRI_MCP_URL', ''), '/'),
        'mcp_token' => (string) env('SRI_MCP_TOKEN', ''),
        'timeout_seconds' => 6,
    ],

    // Integración Fase 1: redir.page — SOLO centros verificados y logística (NO Fase 2)
    'redir' => [
        'api_url' => rtrim((string) env('REDIR_API_URL', 'https://redir.page/api'), '/'),
        'api_key' => (string) env('REDIR_API_KEY', ''),
        'oauth_access_token' => (string) env('REDIR_OAUTH_ACCESS_TOKEN', ''),
        'oauth_client_id' => (string) env('REDIR_OAUTH_CLIENT_ID', ''),
        'oauth_client_secret' => (string) env('REDIR_OAUTH_CLIENT_SECRET', ''),
        'oauth_redirect_uri' => (string) env('REDIR_OAUTH_REDIRECT_URI', 'https://ayudaecuador.online/oauth/redir/callback'),
        'oauth_authorize_url' => (string) env('REDIR_OAUTH_AUTHORIZE_URL', 'https://redir.page/oauth/authorize'),
        'oauth_token_url' => (string) env('REDIR_OAUTH_TOKEN_URL', 'https://redir.page/api/oauth/token'),
        'logo_url' => (string) env('REDIR_QR_LOGO_URL', ''),
        'timeout_seconds' => max(2, min(10, (int) env('REDIR_TIMEOUT_SECONDS', 5))),
        'analytics_cache_ttl_seconds' => max(60, min(1800, (int) env('REDIR_ANALYTICS_TTL', 300))),
    ],

    'lopdp' => [
        'consent_version' => env('LOPDP_CONSENT_VERSION', 'lopdp-ec-2026.1'),
        'retention_days' => (int) env('LOPDP_RETENTION_DAYS', 90),
        'phase2_purge_enabled' => env('PHASE2_PURGE_ENABLED', false) === true,
        'phase2_retention_days' => (int) env('PHASE2_RETENTION_DAYS', 60),
        'arco_sla_business_days' => 15,
        'dpo_contact_email' => env('LOPDP_DPO_EMAIL', 'info@ayudaecuador.online'),
    ],
];
