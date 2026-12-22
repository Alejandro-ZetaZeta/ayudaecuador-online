<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\User;
use App\Services\Security\AuditLogger;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Hash;

final class BootstrapSuperAdminCommand extends Command
{
    protected $signature = 'ayuda:bootstrap-admin
                            {name : Nombre completo del administrador}
                            {email : Correo institucional}
                            {password : Contraseña segura (mínimo 12 caracteres)}';

    protected $description = 'Crea el primer usuario super_admin usando Argon2id y registra auditoría inicial.';

    public function handle(AuditLogger $audit): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        $name = trim((string) $this->argument('name'));
        $password = (string) $this->argument('password');

        if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 12) {
            $this->error('Datos inválidos. La contraseña debe tener al menos 12 caracteres.');
            return self::FAILURE;
        }

        if (User::query()->where('role', 'super_admin')->exists()) {
            $this->error('Ya existe al menos un super_admin registrado.');
            return self::FAILURE;
        }

        $user = User::query()->create([
            'center_id' => null,
            'organization_name' => 'ayudaecuador.online',
            'full_name' => $name,
            'email' => $email,
            'password' => Hash::make($password),
            'role' => 'super_admin',
            'status' => 'active',
        ]);

        $audit->log(
            $user->id,
            'system_cli',
            'user.bootstrap_super_admin',
            'user',
            $user->id,
            null,
            null,
            ['email' => $email, 'role' => 'super_admin'],
            'Creación inicial vía php artisan ayuda:bootstrap-admin'
        );

        $this->info("super_admin creado correctamente (ID {$user->id}).");
        return self::SUCCESS;
    }
}
