<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Models\ArcoRequest;
use App\Models\Center;
use App\Models\CitizenReport;
use App\Services\Security\SocialLinkClassifier;
use App\Services\Security\UrlGuard;
use App\Services\Verification\EcuadorIdValidator;
use PHPUnit\Framework\TestCase;

final class CoreSecurityAndVerificationTest extends TestCase
{
    public function test_validates_ecuador_private_ruc_and_rejects_invalid_length(): void
    {
        $validRuc = EcuadorIdValidator::validate('1790016919001');
        $this->assertTrue($validRuc['valid']);
        $this->assertSame('ruc_sociedad_privada', $validRuc['type']);
        $this->assertSame('17', $validRuc['province_code']);

        $shortId = EcuadorIdValidator::validate('12345');
        $this->assertFalse($shortId['valid']);
        $this->assertSame('desconocido', $shortId['type']);
    }

    public function test_rejects_zero_establishment_ruc_and_out_of_range_province(): void
    {
        $zeroEst = EcuadorIdValidator::validate('1790016919000');
        $this->assertFalse($zeroEst['valid']);

        $badProv = EcuadorIdValidator::validate('9990016919001');
        $this->assertFalse($badProv['valid']);
    }

    public function test_url_guard_blocks_private_loopback_credentials_and_non_https(): void
    {
        $this->assertFalse(UrlGuard::validatePublicHttpsUrl('http://gestionderiesgos.gob.ec/feed/'));
        $this->assertFalse(UrlGuard::validatePublicHttpsUrl('https://127.0.0.1/admin'));
        $this->assertFalse(UrlGuard::validatePublicHttpsUrl('https://169.254.169.254/latest/meta-data/'));
        $this->assertFalse(UrlGuard::validatePublicHttpsUrl('https://localhost/feed.xml'));
        $this->assertFalse(UrlGuard::validatePublicHttpsUrl('https://user:secret@example.com/feed.xml'));
        $this->assertFalse(UrlGuard::isPublicIp('10.0.0.5'));
        $this->assertFalse(UrlGuard::isPublicIp('192.168.1.10'));
        $this->assertTrue(UrlGuard::isPublicIp('8.8.8.8'));
    }

    public function test_social_link_classifier_blocks_unsafe_scheme_and_handles_empty(): void
    {
        $empty = SocialLinkClassifier::inspect(null);
        $this->assertTrue($empty['is_safe_https']);
        $this->assertSame('otro', $empty['platform']);

        $unsafe = SocialLinkClassifier::inspect('http://x.com/riesgos_ec/status/123');
        $this->assertFalse($unsafe['is_safe_https']);
    }

    public function test_lopdp_models_hide_and_encrypt_sensitive_personal_data(): void
    {
        $center = new Center();
        $centerHidden = $center->getHidden();
        foreach (['ruc_or_id', 'representative_name', 'representative_email', 'representative_phone', 'submitted_ip_hash'] as $col) {
            $this->assertContains($col, $centerHidden);
        }
        $centerCasts = $center->getCasts();
        $this->assertSame('encrypted', $centerCasts['ruc_or_id']);
        $this->assertSame('encrypted', $centerCasts['representative_email']);

        $report = new CitizenReport();
        $this->assertContains('reporter_contact', $report->getHidden());
        $this->assertContains('submitted_ip_hash', $report->getHidden());
        $this->assertSame('encrypted', $report->getCasts()['reporter_contact']);

        $arco = new ArcoRequest();
        $this->assertContains('requester_email', $arco->getHidden());
        $this->assertSame('encrypted', $arco->getCasts()['requester_email']);
    }
}
