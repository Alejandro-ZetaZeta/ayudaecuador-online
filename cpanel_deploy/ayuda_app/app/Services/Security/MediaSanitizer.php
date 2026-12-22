<?php

declare(strict_types=1);

namespace App\Services\Security;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Validación MIME real (finfo) y sanitización de archivos subidos.
 */
final class MediaSanitizer
{
    /**
     * Guarda documentos de respaldo de postulación en disco privado (fuera de public_html).
     *
     * @return array{path: string, mime: string}
     */
    public function storePrivateSupportDocument(UploadedFile $file): array
    {
        $maxBytes = ((int) config('ayuda.uploads.private_doc_max_kb', 5120)) * 1024;
        if ($file->getSize() > $maxBytes || $file->getSize() <= 0) {
            throw new RuntimeException('El documento supera el tamaño permitido o está vacío.');
        }

        $realMime = $this->detectRealMime($file->getRealPath());
        $allowed = (array) config('ayuda.uploads.private_doc_mimes', []);
        if (!in_array($realMime, $allowed, true)) {
            throw new RuntimeException('Formato de documento de respaldo no permitido.');
        }

        $ext = match ($realMime) {
            'application/pdf' => 'pdf',
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
            default => throw new RuntimeException('Extensión inválida.'),
        };

        $filename = sprintf('%s/%s.%s', date('Y/m'), Str::uuid()->toString(), $ext);
        $content = file_get_contents($file->getRealPath());
        if ($content === false) {
            throw new RuntimeException('No se pudo leer el archivo subido.');
        }

        Storage::disk((string) config('ayuda.uploads.private_docs_disk', 'private_docs'))
            ->put($filename, $content);

        return [
            'path' => $filename,
            'mime' => $realMime,
        ];
    }

    /**
     * Re-codifica imágenes públicas para eliminar metadatos EXIF/GPS y escribe con nombre aleatorio.
     *
     * @return array{path: string, mime: string}
     */
    public function storePublicUpdatePhoto(UploadedFile $file): array
    {
        $maxBytes = ((int) config('ayuda.uploads.public_photo_max_kb', 4096)) * 1024;
        if ($file->getSize() > $maxBytes || $file->getSize() <= 0) {
            throw new RuntimeException('La fotografía supera el límite de 4 MB o está vacía.');
        }

        $realMime = $this->detectRealMime($file->getRealPath());
        $allowed = (array) config('ayuda.uploads.public_photo_mimes', []);
        if (!in_array($realMime, $allowed, true)) {
            throw new RuntimeException('Solo se permiten imágenes JPG, PNG o WebP.');
        }

        $rawBytes = file_get_contents($file->getRealPath());
        if ($rawBytes === false) {
            throw new RuntimeException('No se pudo leer la fotografía.');
        }

        $cleanBytes = $this->reencodeImageWithoutExif($rawBytes);
        $filename = sprintf('%s/%s.jpg', date('Y/m'), Str::uuid()->toString());

        Storage::disk('public_uploads')->put($filename, $cleanBytes);

        return [
            'path' => '/uploads/updates/' . $filename,
            'mime' => 'image/jpeg',
        ];
    }

    private function detectRealMime(string|false $path): string
    {
        if (!is_string($path) || $path === '' || !is_file($path)) {
            throw new RuntimeException('Archivo temporal inválido.');
        }

        $finfo = new \finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($path);
        if (!is_string($mime) || $mime === '') {
            throw new RuntimeException('No se pudo inspeccionar el tipo MIME real.');
        }

        return $mime;
    }

    private function reencodeImageWithoutExif(string $rawBytes): string
    {
        if (!function_exists('imagecreatefromstring')) {
            throw new RuntimeException('La extensión GD de PHP es obligatoria para sanitizar imágenes.');
        }

        $src = @imagecreatefromstring($rawBytes);
        if ($src === false) {
            throw new RuntimeException('La imagen está dañada o no es válida.');
        }

        $width = imagesx($src);
        $height = imagesy($src);
        $maxDim = 1600;
        $target = $src;

        if ($width > $maxDim || $height > $maxDim) {
            $scale = min($maxDim / max(1, $width), $maxDim / max(1, $height));
            $newW = max(1, (int) round($width * $scale));
            $newH = max(1, (int) round($height * $scale));
            $resized = imagecreatetruecolor($newW, $newH);
            if ($resized !== false) {
                imagecopyresampled($resized, $src, 0, 0, 0, 0, $newW, $newH, $width, $height);
                imagedestroy($src);
                $target = $resized;
            }
        }

        ob_start();
        imagejpeg($target, null, 84);
        $clean = ob_get_clean();
        imagedestroy($target);

        if (!is_string($clean) || $clean === '') {
            throw new RuntimeException('No se pudo re-codificar la imagen.');
        }

        return $clean;
    }
}
