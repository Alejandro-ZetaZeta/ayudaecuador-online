<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Center;
use App\Models\CitizenReport;
use App\Models\User;
use App\Services\AI\CitizenMatcherService;
use App\Services\AI\EntityTriageService;
use App\Services\AI\NeedsExtractorService;
use App\Services\AI\ReportClassifierService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AiController extends Controller
{
    public function triageEntity(Request $request, int $centerId, EntityTriageService $triage): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $center = Center::query()->findOrFail($centerId);

        return response()->json(
            $triage->analyzeCenterApplication($center, (int) $user->id)
        );
    }

    public function extractNeeds(Request $request, NeedsExtractorService $extractor): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'raw_note' => ['required', 'string', 'min:8', 'max:2500'],
        ]);

        if ($user->center_id === null) {
            return response()->json(['error' => 'Tu cuenta no está asociada a ningún centro.'], 403);
        }

        return response()->json(
            $extractor->extractFromFieldNote((string) $validated['raw_note'], (int) $user->center_id, (int) $user->id)
        );
    }

    public function classifyReport(Request $request, ReportClassifierService $classifier): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'report_id' => ['nullable', 'integer', 'exists:citizen_reports,id'],
            'title' => ['required_without:report_id', 'string', 'max:200'],
            'summary' => ['required_without:report_id', 'string', 'max:2500'],
            'source_url' => ['nullable', 'string', 'max:500'],
        ]);

        if (!empty($validated['report_id'])) {
            $report = CitizenReport::query()->findOrFail((int) $validated['report_id']);
            $result = $classifier->classify($report->title, $report->summary, $report->source_url, (int) $user->id);
            $report->update([
                'ai_classification_json' => $result['data'],
            ]);
            return response()->json($result);
        }

        return response()->json(
            $classifier->classify(
                (string) $validated['title'],
                (string) $validated['summary'],
                $validated['source_url'] ?? null,
                (int) $user->id
            )
        );
    }

    public function citizenMatch(Request $request, CitizenMatcherService $matcher): JsonResponse
    {
        $validated = $request->validate([
            'query' => ['required', 'string', 'min:3', 'max:400'],
            'province_id' => ['nullable', 'integer', 'exists:provinces,id'],
        ]);

        return response()->json(
            $matcher->matchDonorQuery(
                (string) $validated['query'],
                isset($validated['province_id']) ? (int) $validated['province_id'] : null
            )
        );
    }
}
