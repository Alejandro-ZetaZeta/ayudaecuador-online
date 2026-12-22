<?php

declare(strict_types=1);

namespace App\Services\Integrations;

use App\Models\Center;
use App\Models\OfficialBulletin;
use Carbon\CarbonImmutable;

/**
 * Exportador nativo al formato abierto LANDDY (.lnd) compatible con Paquidermus Index.
 * Repositorios integrados:
 *  - https://github.com/vikingux/lnd-format
 *  - https://github.com/vikingux/paquidermus-index
 *
 * Aplica Memory Defense estricta: nunca incluye correos personales, cédulas/RUC ni rutas privadas.
 */
final class LndExporter
{
    public function exportVerifiedCenters(): string
    {
        $now = CarbonImmutable::now('America/Guayaquil')->toIso8601String();
        $centers = Center::query()
            ->publicVerified()
            ->with([
                'province:id,name',
                'canton:id,name',
                'needs' => static function ($q): void {
                    $q->whereIn('urgency', ['critica', 'alta', 'media'])
                        ->orderByRaw("FIELD(urgency, 'critica', 'alta', 'media')");
                },
            ])
            ->orderBy('province_id')
            ->orderBy('name')
            ->get();

        $lines = [
            '# Centros de Acopio Verificados — ayudaecuador.online',
            '',
            'Feed público de centros humanitarios verificados en Ecuador (solo Fase 1, sin datos personales PII bajo LOPDP).',
            '',
            "// profile: lnd-1.1 · scope: ayudaecuador · generated_at: {$now} · pii_redacted: true · only_verified: true",
            '',
            '---',
            '',
            '@source ayudaecuador-online',
            'title: ayudaecuador.online — Directorio de Centros de Acopio Verificados',
            'type: referencia',
            'url: https://app.ayudaecuador.online/api/v1/public/centers.lnd',
            '@@',
            '',
        ];

        foreach ($centers as $center) {
            $needsStr = $center->needs->isNotEmpty()
                ? $center->needs
                    ->map(static fn ($n): string => sprintf('[%s|%s] %s (%s)', $n->urgency, $n->category, $n->item_name, $n->quantity_needed ?: 's/d'))
                    ->implode('; ')
                : 'Ninguna necesidad crítica activa reportada';

            $provinceName = $this->cleanLine((string) ($center->province?->name ?? ''));
            $cantonName = $this->cleanLine((string) ($center->canton?->name ?? ''));
            $addressClean = $this->cleanLine($center->address_line);
            $hoursClean = $this->cleanLine((string) ($center->operating_hours ?? 'Por confirmar'));
            $needsClean = $this->cleanLine($needsStr);

            $bodyLines = [
                'name: ' . $this->cleanLine($center->name),
                'slug: ' . $center->slug,
                'entity_type: ' . $center->entity_type,
                'operational_status: ' . $center->operational_status,
                'province: ' . $provinceName,
                'canton: ' . $cantonName,
                'address: ' . $addressClean,
                sprintf('coords: %.7F, %.7F', (float) $center->latitude, (float) $center->longitude),
                'hours: ' . $hoursClean,
                'public_phone: ' . $this->cleanLine((string) ($center->public_contact_phone ?? 'No publicado')),
                'needs: ' . $needsClean,
            ];

            $canonical = implode("\n", $bodyLines);
            $hash = substr(hash('sha256', $canonical), 0, 12);
            $summaryText = sprintf(
                '%s (%s / %s) — %s. Tipo: %s. Estado: %s. Horario: %s. Necesidades: %s.',
                $this->cleanLine($center->name),
                $provinceName,
                $cantonName,
                $addressClean,
                $center->entity_type,
                $center->operational_status,
                $hoursClean,
                $needsClean
            );

            $lines[] = "@claim {$center->slug}";
            $lines[] = 'text: ' . $summaryText;
            $lines[] = 'certainty: Verified';
            $lines[] = 'source: ayudaecuador-online';
            $lines[] = "hash: {$hash}";
            foreach ($bodyLines as $line) {
                $lines[] = $line;
            }
            $lines[] = '@@';
            $lines[] = '';
        }

        return implode("\n", $lines);
    }

    public function exportOfficialBulletins(): string
    {
        $now = CarbonImmutable::now('America/Guayaquil')->toIso8601String();
        $bulletins = OfficialBulletin::query()
            ->where('is_published', true)
            ->with(['province:id,name', 'canton:id,name'])
            ->orderByDesc('published_at')
            ->limit(100)
            ->get();

        $lines = [
            '# Boletines Oficiales — ayudaecuador.online',
            '',
            "// profile: lnd-1.1 · scope: ayudaecuador-bulletins · generated_at: {$now}",
            '',
            '---',
            '',
            '@source ayudaecuador-official-media',
            'title: ayudaecuador.online — Boletines de Medios Oficiales',
            'type: referencia',
            '@@',
            '',
        ];

        foreach ($bulletins as $b) {
            $bodyLines = [
                'tier: ' . $b->media_tier,
                'severity: ' . $b->severity,
                'province: ' . $this->cleanLine((string) ($b->province?->name ?? 'Nacional')),
                'canton: ' . $this->cleanLine((string) ($b->canton?->name ?? 'Todos')),
                'title: ' . $this->cleanLine($b->title),
                'summary: ' . $this->cleanLine($b->body),
                'reference_url: ' . ($b->source_reference_url ?? 'N/A'),
                'published_at: ' . ($b->published_at?->toIso8601String() ?? $now),
            ];

            $hash = substr(hash('sha256', implode("\n", $bodyLines)), 0, 12);
            $lines[] = "@note bulletin-{$b->id}";
            $lines[] = 'type: boletin';
            $lines[] = 'source: ayudaecuador-official-media';
            $lines[] = "hash: {$hash}";
            foreach ($bodyLines as $line) {
                $lines[] = $line;
            }
            $lines[] = '@@';
            $lines[] = '';
        }

        return implode("\n", $lines);
    }

    private function cleanLine(string $value): string
    {
        return trim(preg_replace('/\s+/u', ' ', $value) ?: '');
    }
}
