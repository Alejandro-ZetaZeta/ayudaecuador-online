<?php

declare(strict_types=1);

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class EcuadorLocationsSeeder extends Seeder
{
    public function run(): void
    {
        $provinces = [
            ['id' => 1, 'code' => '01', 'name' => 'Azuay'],
            ['id' => 2, 'code' => '02', 'name' => 'Bolívar'],
            ['id' => 3, 'code' => '03', 'name' => 'Cañar'],
            ['id' => 4, 'code' => '04', 'name' => 'Carchi'],
            ['id' => 5, 'code' => '05', 'name' => 'Cotopaxi'],
            ['id' => 6, 'code' => '06', 'name' => 'Chimborazo'],
            ['id' => 7, 'code' => '07', 'name' => 'El Oro'],
            ['id' => 8, 'code' => '08', 'name' => 'Esmeraldas'],
            ['id' => 9, 'code' => '09', 'name' => 'Guayas'],
            ['id' => 10, 'code' => '10', 'name' => 'Imbabura'],
            ['id' => 11, 'code' => '11', 'name' => 'Loja'],
            ['id' => 12, 'code' => '12', 'name' => 'Los Ríos'],
            ['id' => 13, 'code' => '13', 'name' => 'Manabí'],
            ['id' => 14, 'code' => '14', 'name' => 'Morona Santiago'],
            ['id' => 15, 'code' => '15', 'name' => 'Napo'],
            ['id' => 16, 'code' => '16', 'name' => 'Pastaza'],
            ['id' => 17, 'code' => '17', 'name' => 'Pichincha'],
            ['id' => 18, 'code' => '18', 'name' => 'Tungurahua'],
            ['id' => 19, 'code' => '19', 'name' => 'Zamora Chinchipe'],
            ['id' => 20, 'code' => '20', 'name' => 'Galápagos'],
            ['id' => 21, 'code' => '21', 'name' => 'Sucumbíos'],
            ['id' => 22, 'code' => '22', 'name' => 'Orellana'],
            ['id' => 23, 'code' => '23', 'name' => 'Santo Domingo de los Tsáchilas'],
            ['id' => 24, 'code' => '24', 'name' => 'Santa Elena'],
        ];

        DB::table('provinces')->upsert($provinces, ['id'], ['code', 'name']);

        $cantonsByProvince = [
            1 => ['Cuenca', 'Gualaceo', 'Paute', 'Girón', 'Santa Isabel', 'Sigsig'],
            2 => ['Guaranda', 'San Miguel', 'Chillanes', 'Echeandía'],
            3 => ['Azogues', 'Biblián', 'La Troncal', 'Cañar'],
            4 => ['Tulcán', 'Montúfar', 'Espejo', 'Mira'],
            5 => ['Latacunga', 'Pujilí', 'Salcedo', 'La Maná', 'Saquisilí'],
            6 => ['Riobamba', 'Alausí', 'Guano', 'Colta', 'Chunchi'],
            7 => ['Machala', 'Santa Rosa', 'Pasaje', 'Huaquillas', 'Zaruma', 'El Guabo', 'Arenillas'],
            8 => ['Esmeraldas', 'Atacames', 'Quinindé', 'San Lorenzo', 'Muisne', 'Eloy Alfaro'],
            9 => ['Guayaquil', 'Durán', 'Samborondón', 'Daule', 'Milagro', 'Playas', 'Naranjal', 'El Empalme', 'Balzar', 'Salitre', 'Yaguachi'],
            10 => ['Ibarra', 'Otavalo', 'Cotacachi', 'Antonio Ante'],
            11 => ['Loja', 'Catamayo', 'Cariamanga', 'Macará', 'Saraguro'],
            12 => ['Babahoyo', 'Quevedo', 'Ventanas', 'Vinces', 'Buena Fe', 'Valencia', 'Montalvo'],
            13 => ['Portoviejo', 'Manta', 'Chone', 'Montecristi', 'Jipijapa', 'Sucre', 'Pedernales', 'El Carmen', 'Santa Ana', 'Tosagua', 'Rocafuerte'],
            14 => ['Morona', 'Sucúa', 'Gualaquiza'],
            15 => ['Tena', 'Archidona', 'El Chaco'],
            16 => ['Pastaza', 'Mera', 'Santa Clara'],
            17 => ['Quito', 'Rumiñahui', 'Mejía', 'Cayambe', 'Pedro Moncayo', 'Puerto Quito'],
            18 => ['Ambato', 'Baños de Agua Santa', 'Pelileo', 'Píllaro'],
            19 => ['Zamora', 'Yantzaza'],
            20 => ['San Cristóbal', 'Santa Cruz', 'Isabela'],
            21 => ['Lago Agrio', 'Shushufindi'],
            22 => ['Francisco de Orellana', 'La Joya de los Sachas'],
            23 => ['Santo Domingo', 'La Concordia'],
            24 => ['Santa Elena', 'La Libertad', 'Salinas'],
        ];

        $rows = [];
        foreach ($cantonsByProvince as $provinceId => $cantons) {
            foreach ($cantons as $name) {
                $rows[] = ['province_id' => $provinceId, 'name' => $name];
            }
        }

        DB::table('cantons')->upsert($rows, ['province_id', 'name'], ['name']);
    }
}
