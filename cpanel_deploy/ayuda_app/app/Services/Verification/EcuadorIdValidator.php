<?php

declare(strict_types=1);

namespace App\Services\Verification;

/**
 * Validación algorítmica oficial de Cédula (Módulo 10) y RUC ecuatoriano (Módulo 11).
 */
final class EcuadorIdValidator
{
    /** @return array{valid: bool, type: string, province_code: ?string, reason: string} */
    public static function validate(string $rawId): array
    {
        $id = preg_replace('/\D+/', '', $rawId) ?: '';
        $len = strlen($id);

        if ($len !== 10 && $len !== 13) {
            return [
                'valid' => false,
                'type' => 'desconocido',
                'province_code' => null,
                'reason' => 'Debe tener 10 dígitos (Cédula) o 13 dígitos (RUC).',
            ];
        }

        $prov = (int) substr($id, 0, 2);
        if (($prov < 1 || $prov > 24) && $prov !== 30) {
            return [
                'valid' => false,
                'type' => $len === 13 ? 'ruc' : 'cedula',
                'province_code' => substr($id, 0, 2),
                'reason' => 'Código provincial inicial fuera de rango Ecuador (01-24 o 30).',
            ];
        }

        if ($len === 13 && substr($id, 10, 3) === '000') {
            return [
                'valid' => false,
                'type' => 'ruc',
                'province_code' => substr($id, 0, 2),
                'reason' => 'Número de establecimiento RUC inválido (000).',
            ];
        }

        $third = (int) $id[2];

        // Persona natural (tercer dígito < 6)
        if ($third < 6) {
            $ok = self::checkModulo10(substr($id, 0, 10));
            return [
                'valid' => $ok,
                'type' => $len === 13 ? 'ruc_persona_natural' : 'cedula',
                'province_code' => substr($id, 0, 2),
                'reason' => $ok ? 'Dígito verificador Módulo 10 válido.' : 'Dígito verificador Módulo 10 inválido.',
            ];
        }

        // Entidad pública (tercer dígito = 6)
        if ($len === 13 && $third === 6) {
            $ok = self::checkModulo11($id, [3, 2, 7, 6, 5, 4, 3, 2], 8);
            return [
                'valid' => $ok,
                'type' => 'ruc_sector_publico',
                'province_code' => substr($id, 0, 2),
                'reason' => $ok ? 'RUC sector público válido.' : 'Dígito verificador RUC público inválido.',
            ];
        }

        // Sociedad privada / ONG (tercer dígito = 9)
        if ($len === 13 && $third === 9) {
            $ok = self::checkModulo11($id, [4, 3, 2, 7, 6, 5, 4, 3, 2], 9);
            return [
                'valid' => $ok,
                'type' => 'ruc_sociedad_privada',
                'province_code' => substr($id, 0, 2),
                'reason' => $ok ? 'RUC sociedad/ONG válido.' : 'Dígito verificador RUC sociedad inválido.',
            ];
        }

        return [
            'valid' => false,
            'type' => 'ruc',
            'province_code' => substr($id, 0, 2),
            'reason' => 'Estructura de tercer dígito no reconocida para Ecuador.',
        ];
    }

    private static function checkModulo10(string $tenDigits): bool
    {
        $coeffs = [2, 1, 2, 1, 2, 1, 2, 1, 2];
        $sum = 0;
        for ($i = 0; $i < 9; $i++) {
            $prod = ((int) $tenDigits[$i]) * $coeffs[$i];
            $sum += $prod >= 10 ? $prod - 9 : $prod;
        }
        $check = (10 - ($sum % 10)) % 10;
        return $check === (int) $tenDigits[9];
    }

    /** @param array<int, int> $coeffs */
    private static function checkModulo11(string $digits, array $coeffs, int $checkIndex): bool
    {
        $sum = 0;
        foreach ($coeffs as $i => $coeff) {
            $sum += ((int) $digits[$i]) * $coeff;
        }
        $mod = $sum % 11;
        $check = $mod === 0 ? 0 : 11 - $mod;
        return $check === (int) $digits[$checkIndex];
    }
}
