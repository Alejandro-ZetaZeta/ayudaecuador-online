<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="csrf-token" content="{{ csrf_token() }}">
  <title>ayudaecuador.online — SiteDeck Humanitario en Tiempo Real</title>
  <meta name="description" content="Directorio en tiempo real de centros de acopio verificados en Ecuador, complementario al ECU 911 y organismos oficiales.">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" crossorigin="">
  <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css" crossorigin="">
  <link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.Default.css" crossorigin="">
  <style>
    body { font-family: 'Plus Jakarta Sans', system-ui, sans-serif; background-color: #fafaf9; color: #1c1917; }
    .font-mono { font-family: 'JetBrains Mono', monospace; }
    .tabular-nums { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body class="bg-stone-50 text-stone-900 min-h-screen flex flex-col antialiased">
  <!-- Contrato estricto de barra superior: 3 zonas en una sola línea -->
  <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200">
    <div class="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
      <a href="/" data-tab="directory" class="tab-link text-base font-bold tracking-tight text-stone-950 whitespace-nowrap shrink-0">
        ayudaecuador.online
      </a>

      <nav class="hidden md:flex items-center gap-6 text-sm font-medium text-stone-600">
        <button type="button" data-tab="directory" class="tab-btn whitespace-nowrap shrink-0 text-stone-950 underline underline-offset-8 transition-colors">Centros en Vivo</button>
        <button type="button" data-tab="bulletins" class="tab-btn whitespace-nowrap shrink-0 hover:text-stone-950 transition-colors">Boletines</button>
        <button type="button" data-tab="report" class="tab-btn whitespace-nowrap shrink-0 hover:text-stone-950 transition-colors">Reportar / Link</button>
        <button type="button" data-tab="apply" class="tab-btn whitespace-nowrap shrink-0 hover:text-stone-950 transition-colors">Postular Centro</button>
      </nav>

      <div class="flex items-center shrink-0">
        <button type="button" data-tab="panel" class="tab-btn px-4 py-2 text-xs font-semibold text-white bg-stone-900 rounded-lg hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0">
          Panel Operativo
        </button>
      </div>
    </div>
  </header>

  <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6 pb-24 md:pb-10">
    <!-- Vista 1: SiteDeck Ciudadano en Tiempo Real -->
    <section id="view-directory" class="space-y-6">
      <!-- Encabezado práctico + métricas reales -->
      <div class="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-stone-200 pb-5">
        <div class="space-y-1.5 max-w-2xl">
          <div class="text-xs text-stone-500 flex flex-wrap items-center gap-2">
            <span>Complementario al ECU 911</span>
            <span aria-hidden="true">·</span>
            <span>Solo centros con validación documental</span>
            <span aria-hidden="true">·</span>
            <span>Emergencias de vida: llama al 911</span>
          </div>
          <h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-stone-950 text-balance">
            Centros de acopio y necesidades urgentes en tiempo real
          </h1>
        </div>

        <div class="flex items-center gap-3 text-xs text-stone-600 shrink-0">
          <span class="font-mono tabular-nums" id="live-sync-label">Sincronizando...</span>
          <button type="button" id="btn-toggle-live" class="px-3 py-1.5 rounded-lg border border-stone-300 bg-white font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap">
            Auto-sync: 30s
          </button>
          <button type="button" id="btn-refresh-centers" class="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 whitespace-nowrap">
            Actualizar
          </button>
        </div>
      </div>

      <!-- 4 Métricas reales del SiteDeck -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div class="bg-white border border-stone-200 rounded-xl p-4">
          <div class="text-xs text-stone-500">Centros verificados</div>
          <div id="metric-centers" class="mt-1 text-2xl font-bold text-stone-950 tabular-nums">0</div>
          <div class="mt-1 text-xs text-stone-500">Publicados tras auditoría</div>
        </div>
        <div class="bg-white border border-stone-200 rounded-xl p-4">
          <div class="text-xs text-stone-500">Operativos ahora</div>
          <div id="metric-active" class="mt-1 text-2xl font-bold text-emerald-700 tabular-nums">0</div>
          <div class="mt-1 text-xs text-stone-500">Recibiendo donaciones</div>
        </div>
        <div class="bg-white border border-stone-200 rounded-xl p-4">
          <div class="text-xs text-stone-500">Necesidades críticas</div>
          <div id="metric-critical" class="mt-1 text-2xl font-bold text-red-700 tabular-nums">0</div>
          <div class="mt-1 text-xs text-stone-500">Prioridad inmediata</div>
        </div>
        <div class="bg-white border border-stone-200 rounded-xl p-4">
          <div class="text-xs text-stone-500">Provincias cubiertas</div>
          <div id="metric-provinces" class="mt-1 text-2xl font-bold text-stone-950 tabular-nums">0</div>
          <div class="mt-1 text-xs text-stone-500">Cobertura territorial</div>
        </div>
      </div>

      <!-- Barra de búsqueda + Asistente IA + Filtros segmentados estilo Cilo -->
      <div class="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div class="lg:col-span-6">
            <label for="ai-donor-query" class="block text-xs font-semibold text-stone-700 mb-1.5">
              ¿Qué deseas donar o qué cantón buscas? (Búsqueda rápida o consulta IA)
            </label>
            <div class="flex gap-2">
              <input id="ai-donor-query" type="text" placeholder="Ej: Tengo agua y pañales en Quito o Portoviejo..." class="flex-1 min-w-0 rounded-lg border border-stone-300 bg-stone-50 px-3 py-2 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-700">
              <button type="button" id="btn-ai-match" class="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 whitespace-nowrap shrink-0">
                Preguntar a IA
              </button>
            </div>
          </div>

          <div class="lg:col-span-6 grid grid-cols-2 sm:grid-cols-3 gap-2">
            <div>
              <label for="filter-province" class="block text-xs text-stone-500 mb-1">Provincia</label>
              <select id="filter-province" class="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs bg-white"><option value="">Todas</option></select>
            </div>
            <div>
              <label for="filter-canton" class="block text-xs text-stone-500 mb-1">Cantón</label>
              <select id="filter-canton" class="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs bg-white"><option value="">Todos</option></select>
            </div>
            <div class="col-span-2 sm:col-span-1">
              <label for="filter-urgency" class="block text-xs text-stone-500 mb-1">Urgencia</label>
              <select id="filter-urgency" class="w-full rounded-lg border border-stone-300 px-2.5 py-2 text-xs bg-white">
                <option value="">Todas</option>
                <option value="critica">Crítica</option>
                <option value="alta">Alta</option>
                <option value="media">Media</option>
              </select>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <!-- Filtros segmentados funcionales por categoría -->
          <div class="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg" role="group" aria-label="Filtrar por categoría">
            <button type="button" data-cat="" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md bg-white text-stone-950 shadow-sm whitespace-nowrap">Todo</button>
            <button type="button" data-cat="agua" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Agua</button>
            <button type="button" data-cat="alimentos" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Alimentos</button>
            <button type="button" data-cat="medicina" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Medicina</button>
            <button type="button" data-cat="ropa" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Ropa</button>
            <button type="button" data-cat="voluntarios" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Voluntarios</button>
            <button type="button" data-cat="logistica" class="cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Logística</button>
          </div>

          <div class="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
            <button type="button" id="mode-split" class="view-mode-btn px-3 py-1.5 text-xs font-medium rounded-md bg-white text-stone-950 shadow-sm whitespace-nowrap">Mapa + Tarjetas</button>
            <button type="button" id="mode-table" class="view-mode-btn px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap">Tabla Rápida</button>
          </div>
        </div>

        <div id="ai-match-result" class="hidden rounded-lg bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-950 space-y-1"></div>
      </div>

      <!-- Modo 1: Mapa + Directorio -->
      <div id="directory-split-view" class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div class="lg:col-span-7 bg-white border border-stone-200 rounded-xl overflow-hidden">
          <div id="ecuador-map" class="w-full h-[380px] lg:h-[580px]"></div>
        </div>
        <div class="lg:col-span-5 flex flex-col">
          <div class="flex items-center justify-between mb-3">
            <h2 class="text-sm font-bold text-stone-900">Directorio verificado (<span id="centers-count" class="tabular-nums">0</span>)</h2>
            <span class="text-xs text-stone-500">Haz clic para abrir ficha y ruta</span>
          </div>
          <div id="centers-list" class="space-y-3 max-h-[540px] overflow-y-auto pr-1"></div>
        </div>
      </div>

      <!-- Modo 2: Tabla de Alta Densidad estilo Cilo Data Table -->
      <div id="directory-table-view" class="hidden bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr class="border-b border-stone-200 bg-stone-50 text-stone-500 font-semibold">
                <th class="py-3 px-4">Centro Verificado</th>
                <th class="py-3 px-4">Provincia / Cantón</th>
                <th class="py-3 px-4">Estado</th>
                <th class="py-3 px-4">Necesidad Prioritaria</th>
                <th class="py-3 px-4">Horario</th>
                <th class="py-3 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody id="centers-table-body" class="divide-y divide-stone-100"></tbody>
          </table>
        </div>
      </div>

      <!-- Reportes Interactivos de Inteligencia Territorial y Déficit por Categoría -->
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2">
        <div class="lg:col-span-6 bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-stone-950">Déficit Activo por Categoría</h3>
              <p class="text-xs text-stone-500">Haz clic en una barra para filtrar mapa y directorio.</p>
            </div>
            <span id="intel-cat-scope" class="text-xs font-mono text-stone-500">Todo Ecuador</span>
          </div>
          <div id="intel-category-bars" class="space-y-2.5"></div>
        </div>
        <div class="lg:col-span-6 bg-white border border-stone-200 rounded-xl p-5 space-y-3">
          <div class="flex items-center justify-between gap-2">
            <div>
              <h3 class="text-sm font-bold text-stone-950">Cobertura Territorial por Provincia</h3>
              <p class="text-xs text-stone-500">Haz clic para enfocar los centros verificados de la provincia.</p>
            </div>
            <button type="button" id="btn-clear-intel-filters" class="hidden text-xs font-semibold text-emerald-700 hover:underline">Limpiar filtro</button>
          </div>
          <div id="intel-province-bars" class="space-y-2.5"></div>
        </div>
      </div>
    </section>

    <!-- Vista 2: Boletines Oficiales y Reportes Validados -->
    <section id="view-bulletins" class="hidden space-y-5">
      <div class="border-b border-stone-200 pb-4">
        <h2 class="text-2xl font-bold text-stone-950">Boletines Oficiales y Reportes Validados</h2>
        <p class="text-sm text-stone-600 mt-1">Emitidos por medios oficiales según su capa territorial (nacional, provincial o cantonal) y reportes verificados.</p>
      </div>
      <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div class="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <h3 class="text-sm font-bold text-stone-900">Boletines Oficiales</h3>
          <div id="bulletins-list" class="divide-y divide-stone-100"></div>
        </div>
        <div class="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
          <h3 class="text-sm font-bold text-stone-900">Reportes Ciudadanos y Enlaces Validados</h3>
          <div id="verified-reports-list" class="divide-y divide-stone-100"></div>
        </div>
      </div>
    </section>

    <!-- Vista 3: Reporte Ciudadano / Link Social / RSS -->
    <section id="view-report" class="hidden max-w-2xl mx-auto bg-white border border-stone-200 rounded-xl p-6 space-y-4">
      <div class="space-y-1">
        <div class="text-xs text-stone-500">Moderación obligatoria por medios oficiales antes de publicar</div>
        <h2 class="text-xl font-bold text-stone-950">Reportar Necesidad o Aportar Link Social / RSS</h2>
      </div>
      <form id="form-citizen-report" class="space-y-3 text-sm">
        <div>
          <label class="block text-xs font-semibold text-stone-700 mb-1">Título del reporte</label>
          <input name="title" required minlength="5" maxlength="200" placeholder="Ej: Faltan kits de higiene en parroquia Tarqui" class="w-full rounded-lg border border-stone-300 px-3 py-2">
        </div>
        <div>
          <label class="block text-xs font-semibold text-stone-700 mb-1">Detalle verificable</label>
          <textarea name="summary" required minlength="10" maxlength="2000" rows="3" placeholder="Describe qué insumos urgen, referencia exacta y horario." class="w-full rounded-lg border border-stone-300 px-3 py-2"></textarea>
        </div>
        <div>
          <label class="block text-xs font-semibold text-stone-700 mb-1">Enlace HTTPS de red social o feed RSS (opcional)</label>
          <input name="source_url" type="url" placeholder="https://x.com/... o https://www.facebook.com/... o feed .xml" class="w-full rounded-lg border border-stone-300 px-3 py-2">
          <p class="text-xs text-stone-500 mt-1">Compatible con X/Twitter, Facebook, Instagram, TikTok, YouTube, Telegram, sitios .gob.ec y RSS.</p>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select name="province_id" id="report-province" class="rounded-lg border border-stone-300 px-3 py-2 bg-white"><option value="">Provincia (opcional)</option></select>
          <select name="canton_id" id="report-canton" class="rounded-lg border border-stone-300 px-3 py-2 bg-white"><option value="">Cantón (opcional)</option></select>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input name="reporter_name" placeholder="Tu nombre o colectivo (opcional)" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="reporter_contact" placeholder="Contacto privado para validar (opcional)" class="rounded-lg border border-stone-300 px-3 py-2">
        </div>
        <label class="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 text-xs text-stone-700 cursor-pointer">
          <input type="checkbox" name="lopdp_consent_accepted" value="1" required class="mt-0.5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-700">
          <span>
            Autorizo el tratamiento de mi aporte y datos opcionales de contacto exclusivamente para verificación humanitaria conforme a la
            <button type="button" data-open-lopdp class="font-semibold text-emerald-800 underline">LOPDP del Ecuador</button>
            (tu contacto privado nunca se publica y se anonimiza a los 90 días).
          </span>
        </label>
        <button type="submit" class="w-full py-2.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800">Enviar a Revisión Oficial</button>
        <div id="citizen-report-msg" class="text-xs"></div>
      </form>
    </section>

    <!-- Vista 4: Stepper de 3 Pasos estilo Cilo para Postular Centro -->
    <section id="view-apply" class="hidden max-w-3xl mx-auto bg-white border border-stone-200 rounded-xl p-6 space-y-5">
      <div class="space-y-1">
        <div class="text-xs text-stone-500">Validación humana obligatoria · Documentación cifrada en almacenamiento privado</div>
        <h2 class="text-xl font-bold text-stone-950">Postular Nuevo Centro de Acopio</h2>
      </div>

      <!-- Indicador Stepper 3 pasos -->
      <div class="grid grid-cols-3 gap-2 text-xs">
        <button type="button" data-step="1" class="apply-step-ind py-2 px-3 rounded-lg bg-stone-900 text-white font-semibold text-left">1. Entidad y RUC</button>
        <button type="button" data-step="2" class="apply-step-ind py-2 px-3 rounded-lg bg-stone-100 text-stone-600 font-medium text-left">2. Ubicación</button>
        <button type="button" data-step="3" class="apply-step-ind py-2 px-3 rounded-lg bg-stone-100 text-stone-600 font-medium text-left">3. Respaldo Privado</button>
      </div>

      <form id="form-apply-center" class="space-y-4 text-sm" enctype="multipart/form-data">
        <div data-step-panel="1" class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input name="name" required placeholder="Nombre oficial del centro o entidad" class="sm:col-span-2 rounded-lg border border-stone-300 px-3 py-2">
          <select name="entity_type" required class="rounded-lg border border-stone-300 px-3 py-2 bg-white">
            <option value="ong">ONG / Fundación</option>
            <option value="iglesia">Iglesia / Parroquia</option>
            <option value="municipio">Municipio / GAD</option>
            <option value="universidad">Universidad</option>
            <option value="empresa_privada">Empresa Privada</option>
            <option value="colectivo_ciudadano">Colectivo Ciudadano</option>
            <option value="otro">Otro</option>
          </select>
          <input name="ruc_or_id" required placeholder="RUC (13 dígitos) o Cédula (10 dígitos)" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="representative_name" required placeholder="Nombre del representante" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="representative_email" type="email" required placeholder="Correo institucional" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="representative_phone" required placeholder="Teléfono privado de verificación" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="public_contact_phone" placeholder="Teléfono público para donantes (opcional)" class="rounded-lg border border-stone-300 px-3 py-2">
          <div class="sm:col-span-2 flex justify-end pt-2">
            <button type="button" data-goto-step="2" class="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold">Continuar a Ubicación</button>
          </div>
        </div>

        <div data-step-panel="2" class="hidden grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select name="province_id" id="apply-province" required class="rounded-lg border border-stone-300 px-3 py-2 bg-white"><option value="">Selecciona provincia</option></select>
          <select name="canton_id" id="apply-canton" required class="rounded-lg border border-stone-300 px-3 py-2 bg-white"><option value="">Selecciona cantón</option></select>
          <input name="address_line" required placeholder="Dirección exacta y calles transversales" class="sm:col-span-2 rounded-lg border border-stone-300 px-3 py-2">
          <input name="latitude" type="number" step="0.000001" value="-0.180653" required placeholder="Latitud" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="longitude" type="number" step="0.000001" value="-78.467834" required placeholder="Longitud" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="operating_hours" placeholder="Horario de atención (ej: L-D 08h00 a 18h00)" class="sm:col-span-2 rounded-lg border border-stone-300 px-3 py-2">
          <div class="sm:col-span-2 flex justify-between pt-2">
            <button type="button" data-goto-step="1" class="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold">Atrás</button>
            <button type="button" data-goto-step="3" class="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold">Continuar a Respaldo</button>
          </div>
        </div>

        <div data-step-panel="3" class="hidden space-y-4">
          <div class="border border-dashed border-stone-300 rounded-xl p-5 bg-stone-50 space-y-2">
            <label class="block text-xs font-semibold text-stone-800">Documento de respaldo institucional (PDF, JPG, PNG o WebP · máx 5 MB)</label>
            <p class="text-xs text-stone-500">Se guarda cifrado fuera de public_html. Nunca es accesible sin credenciales de super_admin.</p>
            <input name="support_document" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" required class="w-full text-xs pt-2">
          </div>
          <label class="flex items-start gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3.5 text-xs text-stone-700 cursor-pointer">
            <input type="checkbox" name="lopdp_consent_accepted" value="1" required class="mt-0.5 rounded border-stone-300 text-emerald-700 focus:ring-emerald-700">
            <span>
              Declaro bajo la <button type="button" data-open-lopdp class="font-semibold text-emerald-800 underline">LOPDP del Ecuador</button>
              que estoy facultado para postular este centro y acepto el cifrado y validación documental del RUC/cédula y datos de contacto del representante (no visibles en feeds públicos).
            </span>
          </label>
          <div class="flex justify-between">
            <button type="button" data-goto-step="2" class="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold">Atrás</button>
            <button type="submit" class="px-5 py-2.5 rounded-lg bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800">Enviar Postulación</button>
          </div>
        </div>

        <div id="apply-center-msg" class="text-xs"></div>
      </form>
    </section>

    <!-- Vista 5: Panel Operativo Multi-Rol -->
    <section id="view-panel" class="hidden space-y-4">
      <div id="panel-login-box" class="max-w-md mx-auto bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <div>
          <h2 class="text-lg font-bold text-stone-950">Panel Operativo</h2>
          <p class="text-xs text-stone-500">Acceso para administradores generales, medios oficiales y equipos de centros verificados.</p>
        </div>
        <form id="form-login" class="space-y-3 text-sm">
          <input name="email" type="email" required placeholder="Correo institucional" class="w-full rounded-lg border border-stone-300 px-3 py-2">
          <input name="password" type="password" required placeholder="Contraseña" class="w-full rounded-lg border border-stone-300 px-3 py-2">
          <button type="submit" class="w-full py-2.5 rounded-lg bg-stone-900 text-white font-semibold hover:bg-stone-800">Iniciar Sesión</button>
          <div id="login-msg" class="text-xs text-red-700"></div>
        </form>
      </div>

      <div id="panel-workspace" class="hidden bg-white border border-stone-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
          <div>
            <div id="panel-user-name" class="font-bold text-base text-stone-950"></div>
            <div id="panel-user-role" class="font-mono text-xs text-stone-500"></div>
          </div>
          <button id="btn-logout" class="px-3.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold hover:bg-stone-100">Cerrar Sesión</button>
        </div>
        <div id="panel-role-content" class="space-y-5 text-sm"></div>
      </div>
    </section>
  </main>

  <!-- Slide-over Dossier Drawer para Centro Verificado -->
  <div id="center-drawer-backdrop" class="hidden fixed inset-0 z-40 bg-stone-950/40 backdrop-blur-[1px]"></div>
  <aside id="center-drawer" class="hidden fixed top-0 right-0 bottom-0 z-50 w-full max-w-lg bg-white border-l border-stone-200 shadow-xl flex flex-col">
    <div class="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div id="drawer-subtitle" class="text-xs text-stone-500 truncate"></div>
        <h2 id="drawer-title" class="text-lg font-bold text-stone-950 truncate"></h2>
      </div>
      <button type="button" id="btn-close-drawer" class="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold hover:bg-stone-100 shrink-0">Cerrar</button>
    </div>
    <div id="drawer-body" class="flex-1 overflow-y-auto p-5 space-y-5 text-sm"></div>
  </aside>

  <!-- Barra inferior móvil en zona ergonómica del pulgar (<=15% viewport) -->
  <nav class="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur border-t border-stone-200 grid grid-cols-4 h-14 text-[11px] font-medium">
    <button type="button" data-tab="directory" class="tab-btn flex items-center justify-center text-stone-950 font-semibold">Mapa</button>
    <button type="button" data-tab="bulletins" class="tab-btn flex items-center justify-center text-stone-600">Boletines</button>
    <button type="button" data-tab="report" class="tab-btn flex items-center justify-center text-stone-600">Reportar</button>
    <button type="button" data-tab="apply" class="tab-btn flex items-center justify-center text-stone-600">Postular</button>
  </nav>

  <footer class="bg-white border-t border-stone-200 py-4 px-4 sm:px-6 text-xs text-stone-500 hidden md:block">
    <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
      <span>ayudaecuador.online · Aporte abierto de entusideas.com · Licencia MITNC-1.0 · Cumplimiento LOPDP Ecuador</span>
      <div class="flex flex-wrap items-center gap-4 font-mono">
        <button type="button" data-open-lopdp class="hover:text-stone-900 underline font-sans font-semibold text-emerald-800">Privacidad LOPDP &amp; Derechos ARCO+</button>
        <a href="/api/v1/public/centers.geojson" target="_blank" rel="noopener" class="hover:text-stone-900 underline">GeoJSON</a>
        <a href="/api/v1/public/centers.lnd" target="_blank" rel="noopener" class="hover:text-stone-900 underline">LANDDY .lnd</a>
        <a href="/api/v1/openapi.json" target="_blank" rel="noopener" class="hover:text-stone-900 underline">OpenAPI 3.1</a>
        <a href="https://github.com/vikingux/paquidermus-index" target="_blank" rel="noopener" class="hover:text-stone-900 underline">paquidermus-index</a>
      </div>
    </div>
  </footer>

  <!-- Modal LOPDP Ecuador & Ejercicio de Derechos ARCO+ -->
  <div id="lopdp-modal-backdrop" class="hidden fixed inset-0 z-50 bg-stone-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
    <div class="bg-white border border-stone-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 text-xs">
      <div class="flex items-start justify-between gap-3 border-b border-stone-200 pb-3">
        <div>
          <div class="text-stone-500 font-medium">Ley Orgánica de Protección de Datos Personales (LOPDP Ecuador)</div>
          <h2 class="text-lg font-bold text-stone-950">Privacidad, Seguridad de Datos y Derechos ARCO+</h2>
        </div>
        <button type="button" id="btn-close-lopdp" class="px-3 py-1.5 rounded-lg border border-stone-300 font-semibold hover:bg-stone-100">Cerrar</button>
      </div>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-stone-700">
        <div class="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-1">
          <div class="font-bold text-stone-900">Minimización y Cero-PII Público</div>
          <p>Los endpoints públicos, GeoJSON y LANDDY (.lnd) jamás exponen cédulas, RUC, correos, teléfonos personales ni IP.</p>
        </div>
        <div class="rounded-lg border border-stone-200 bg-stone-50 p-3 space-y-1">
          <div class="font-bold text-stone-900">Cifrado, Bóveda y Retención (90 días)</div>
          <p>Cifrado AES-256 en reposo, hash HMAC para IPs, eliminación de EXIF en fotos y anonimización automática a los 90 días.</p>
        </div>
      </div>
      <form id="form-lopdp-arco" class="space-y-3 border-t border-stone-200 pt-4">
        <h3 class="text-sm font-bold text-stone-950">Ejercer Derechos ARCO+ (Plazo legal: 15 días hábiles)</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <select name="right_type" required class="rounded-lg border border-stone-300 px-3 py-2 bg-white">
            <option value="acceso">Acceso a mis datos</option>
            <option value="rectificacion">Rectificación</option>
            <option value="actualizacion">Actualización</option>
            <option value="eliminacion">Eliminación / Supresión</option>
            <option value="oposicion">Oposición al tratamiento</option>
            <option value="portabilidad">Portabilidad</option>
            <option value="revocatoria">Revocatoria del consentimiento</option>
          </select>
          <select name="subject_scope" required class="rounded-lg border border-stone-300 px-3 py-2 bg-white">
            <option value="center_application">Postulación de centro</option>
            <option value="citizen_report">Reporte ciudadano</option>
            <option value="center_staff">Personal de centro</option>
            <option value="general">Consulta general</option>
          </select>
          <input name="requester_name" required minlength="3" maxlength="150" placeholder="Nombre completo del titular" class="rounded-lg border border-stone-300 px-3 py-2">
          <input name="requester_email" type="email" required maxlength="190" placeholder="Correo para recibir respuesta" class="rounded-lg border border-stone-300 px-3 py-2">
        </div>
        <input name="reference_uuid" maxlength="36" placeholder="UUID de referencia (opcional)" class="w-full rounded-lg border border-stone-300 px-3 py-2 font-mono">
        <textarea name="details" required minlength="10" maxlength="2000" rows="3" placeholder="Describe tu solicitud conforme a la LOPDP del Ecuador." class="w-full rounded-lg border border-stone-300 px-3 py-2"></textarea>
        <label class="flex items-start gap-2 text-stone-700 cursor-pointer">
          <input type="checkbox" name="lopdp_consent_accepted" value="1" required class="mt-0.5 rounded border-stone-300 text-emerald-700">
          <span>Confirmo que soy el titular o representante autorizado y consiento el tratamiento de esta solicitud ARCO+.</span>
        </label>
        <button type="submit" class="w-full py-2.5 rounded-lg bg-stone-900 text-white font-semibold hover:bg-stone-800">Registrar Solicitud ARCO+</button>
        <div id="lopdp-arco-msg" class="text-xs"></div>
      </form>
    </div>
  </div>

  <script>
    window.__INITIAL_CENTER_SLUG__ = @json($initialSlug ?? null);
    window.__OPEN_PANEL__ = @json($openPanel ?? false);
  </script>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin=""></script>
  <script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js" crossorigin=""></script>
  <script src="/assets/js/portal.js"></script>
</body>
</html>
