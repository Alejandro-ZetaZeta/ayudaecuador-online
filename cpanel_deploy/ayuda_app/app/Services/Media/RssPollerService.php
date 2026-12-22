<?php

declare(strict_types=1);

namespace App\Services\Media;

use App\Models\CitizenReport;
use App\Models\RssSource;
use App\Services\Security\SocialLinkClassifier;
use App\Services\Security\UrlGuard;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Throwable;

/**
 * Ingesta segura de feeds RSS/Atom de medios oficiales y organizaciones verificadas.
 * Protección anti-SSRF (UrlGuard) y anti-XXE (LIBXML_NONET), siempre como pending_review.
 */
final class RssPollerService
{
    public function pollActiveSources(): array
    {
        $now = CarbonImmutable::now('America/Guayaquil');
        $sources = RssSource::query()
            ->where('status', 'active')
            ->get();

        $summary = [
            'sources_checked' => 0,
            'items_created' => 0,
            'errors' => 0,
        ];

        foreach ($sources as $source) {
            if ($source->last_fetched_at !== null) {
                $nextDue = CarbonImmutable::instance($source->last_fetched_at)
                    ->addSeconds(max(60, (int) $source->poll_interval_sec));
                if ($nextDue->isFuture()) {
                    continue;
                }
            }

            $summary['sources_checked']++;
            $created = $this->pollSingleSource($source, $now);
            if ($created === -1) {
                $summary['errors']++;
            } else {
                $summary['items_created'] += $created;
            }
        }

        return $summary;
    }

    private function pollSingleSource(RssSource $source, CarbonImmutable $now): int
    {
        if (!UrlGuard::validatePublicHttpsUrl($source->feed_url)) {
            $source->update([
                'last_fetched_at' => $now->format('Y-m-d H:i:s'),
                'last_error' => 'URL bloqueada por política anti-SSRF.',
            ]);
            return -1;
        }

        try {
            $headers = ['User-Agent' => 'AyudaEcuadorRSSBot/1.0 (+https://ayudaecuador.online)'];
            if (!empty($source->etag)) {
                $headers['If-None-Match'] = $source->etag;
            }
            if (!empty($source->last_modified)) {
                $headers['If-Modified-Since'] = $source->last_modified;
            }

            $response = Http::timeout(8)
                ->withHeaders($headers)
                ->get($source->feed_url);

            if ($response->status() === 304) {
                $source->update([
                    'last_fetched_at' => $now->format('Y-m-d H:i:s'),
                    'last_error' => null,
                ]);
                return 0;
            }

            if (!$response->successful()) {
                $source->update([
                    'last_fetched_at' => $now->format('Y-m-d H:i:s'),
                    'last_error' => 'HTTP ' . $response->status(),
                ]);
                return -1;
            }

            $xmlBody = $response->body();
            $items = $this->parseFeedItemsSafely($xmlBody);
            $inserted = 0;

            foreach (array_slice($items, 0, 15) as $item) {
                $link = $item['link'];
                if ($link !== '' && !UrlGuard::validatePublicHttpsUrl($link)) {
                    continue;
                }

                if ($link !== '' && CitizenReport::query()->where('source_url', $link)->exists()) {
                    continue;
                }

                $linkMeta = SocialLinkClassifier::inspect($link !== '' ? $link : null);

                CitizenReport::query()->create([
                    'uuid' => Str::uuid()->toString(),
                    'rss_source_id' => $source->id,
                    'reporter_name' => $source->organization_name,
                    'province_id' => $source->province_id,
                    'canton_id' => $source->canton_id,
                    'source_url' => $link !== '' ? substr($link, 0, 500) : null,
                    'source_platform' => $link !== '' ? $linkMeta['platform'] : 'rss',
                    'social_handle' => $linkMeta['handle'],
                    'title' => mb_substr($item['title'], 0, 200),
                    'summary' => mb_substr($item['summary'], 0, 2000),
                    'verification_status' => 'pending_review',
                    'created_at' => $now->format('Y-m-d H:i:s'),
                ]);
                $inserted++;
            }

            $source->update([
                'last_fetched_at' => $now->format('Y-m-d H:i:s'),
                'etag' => $response->header('ETag') ?: $source->etag,
                'last_modified' => $response->header('Last-Modified') ?: $source->last_modified,
                'last_error' => null,
            ]);

            return $inserted;
        } catch (Throwable $e) {
            $source->update([
                'last_fetched_at' => $now->format('Y-m-d H:i:s'),
                'last_error' => mb_substr($e->getMessage(), 0, 250),
            ]);
            return -1;
        }
    }

    /**
     * @return list<array{title: string, summary: string, link: string}>
     */
    private function parseFeedItemsSafely(string $xml): array
    {
        $prev = libxml_use_internal_errors(true);
        $doc = simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET | LIBXML_NOCDATA);
        libxml_clear_errors();
        libxml_use_internal_errors($prev);

        if ($doc === false) {
            return [];
        }

        $items = [];

        // Formato RSS 2.0
        if (isset($doc->channel->item)) {
            foreach ($doc->channel->item as $entry) {
                $title = trim(strip_tags((string) ($entry->title ?? '')));
                $desc = trim(strip_tags((string) ($entry->description ?? '')));
                $link = trim((string) ($entry->link ?? ''));
                if ($title !== '') {
                    $items[] = [
                        'title' => $title,
                        'summary' => $desc !== '' ? $desc : $title,
                        'link' => $link,
                    ];
                }
            }
        }

        // Formato Atom
        if ($items === [] && isset($doc->entry)) {
            foreach ($doc->entry as $entry) {
                $title = trim(strip_tags((string) ($entry->title ?? '')));
                $desc = trim(strip_tags((string) ($entry->summary ?? $entry->content ?? '')));
                $link = '';
                if (isset($entry->link['href'])) {
                    $link = trim((string) $entry->link['href']);
                }
                if ($title !== '') {
                    $items[] = [
                        'title' => $title,
                        'summary' => $desc !== '' ? $desc : $title,
                        'link' => $link,
                    ];
                }
            }
        }

        return $items;
    }
}
