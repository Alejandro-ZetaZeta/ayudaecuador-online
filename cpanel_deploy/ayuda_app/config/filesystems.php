<?php

declare(strict_types=1);

return [
    'default' => env('FILESYSTEM_DISK', 'local'),

    'disks' => [
        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => false,
            'throw' => false,
        ],

        // Documentos de respaldo de postulación: estrictamente privados fuera de public_html
        'private_docs' => [
            'driver' => 'local',
            'root' => storage_path('app/private_docs'),
            'visibility' => 'private',
            'serve' => false,
            'throw' => true,
        ],

        // Solo fotos re-codificadas sin EXIF para reportes públicos
        'public_uploads' => [
            'driver' => 'local',
            'root' => public_path('uploads/updates'),
            'url' => '/uploads/updates',
            'visibility' => 'public',
            'throw' => true,
        ],
    ],
];
