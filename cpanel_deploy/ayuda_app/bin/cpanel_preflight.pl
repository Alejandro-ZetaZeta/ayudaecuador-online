#!/usr/bin/env perl
use strict;
use warnings;
use IO::Socket::INET;
use File::Spec;

print "=== ayudaecuador.online · cPanel Preflight (Perl) ===\n";

my $app_root = File::Spec->rel2abs(File::Spec->catdir(File::Spec->curdir()));
my $env_file = File::Spec->catfile($app_root, '.env');
my $private_docs = File::Spec->catdir($app_root, 'storage', 'app', 'private_docs');

# 1. Verificar PHP 8.4 y extensiones clave
my $php_ver = `php -r 'echo PHP_VERSION;' 2>/dev/null`;
chomp($php_ver);
print "[PHP] Versión detectada: " . ($php_ver || 'NO ENCONTRADO') . "\n";

my @required_ext = qw(pdo_mysql mbstring openssl libxml curl json);
my @cache_media_ext = qw(redis memcached apcu gd imagick);

my $loaded_raw = `php -m 2>/dev/null`;
my %loaded = map { lc($_) => 1 } split(/\s+/, $loaded_raw);

for my $ext (@required_ext) {
    printf("  - Extensión obligatoria %-10s : %s\n", $ext, $loaded{$ext} ? 'OK' : 'FALTA');
}
for my $ext (@cache_media_ext) {
    printf("  - Extensión caché/media %-10s : %s\n", $ext, $loaded{$ext} ? 'OK' : 'No cargada');
}

# 2. Verificar permisos de .env y aislamiento de private_docs
if (-e $env_file) {
    my @st = stat($env_file);
    my $mode = $st[2] & 07777;
    printf("[SEGURIDAD] .env permisos: %04o (%s)\n", $mode, ($mode <= 0600 ? 'OK' : 'RECOMENDADO chmod 0600'));
} else {
    print "[SEGURIDAD] .env no existe aún (copia .env.example -> .env)\n";
}

print "[ALMACENAMIENTO] private_docs: " . (-d $private_docs ? 'OK (existe fuera de public_html)' : 'Se creará al migrar/postular') . "\n";

# 3. Verificar sockets locales de Redis y Memcached
sub check_tcp {
    my ($label, $host, $port) = @_;
    my $sock = IO::Socket::INET->new(
        PeerAddr => $host,
        PeerPort => $port,
        Proto    => 'tcp',
        Timeout  => 2,
    );
    if ($sock) {
        close($sock);
        print "[SERVICIO] $label ($host:$port): DISPONIBLE\n";
    } else {
        print "[SERVICIO] $label ($host:$port): no responde en socket local\n";
    }
}

check_tcp('Redis L2', '127.0.0.1', 6379);
check_tcp('Memcached', '127.0.0.1', 11211);

print "=== Preflight finalizado ===\n";
