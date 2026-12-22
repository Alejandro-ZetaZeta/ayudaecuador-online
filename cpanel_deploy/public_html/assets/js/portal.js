(() => {
  const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
  let provincesData = [];
  let currentCenters = [];
  let selectedCategory = '';
  let viewMode = 'split';
  let autoSyncEnabled = true;
  let syncTimer = null;
  let map = null;
  let markersCluster = null;

  const escapeHtml = (str) =>
    String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function apiFetch(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (csrfToken && (!options.method || options.method !== 'GET')) {
      headers.set('X-CSRF-TOKEN', csrfToken);
    }
    headers.set('Accept', 'application/json');
    const res = await fetch(url, { ...options, headers, credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `Error HTTP ${res.status}`);
    }
    return data;
  }

  function switchTab(tabName) {
    ['directory', 'bulletins', 'report', 'apply', 'panel'].forEach((name) => {
      document.getElementById(`view-${name}`)?.classList.toggle('hidden', name !== tabName);
    });
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const target = btn.getAttribute('data-tab');
      if (target === 'panel') return;
      const active = target === tabName;
      btn.classList.toggle('text-stone-950', active);
      btn.classList.toggle('underline', active && !btn.closest('nav.md\\:hidden'));
      btn.classList.toggle('underline-offset-8', active && !btn.closest('nav.md\\:hidden'));
      btn.classList.toggle('font-semibold', active);
    });
    if (tabName === 'directory' && map) {
      setTimeout(() => map.invalidateSize(), 120);
    }
    if (tabName === 'bulletins') {
      loadBulletins();
    }
    if (tabName === 'panel') {
      loadCurrentUser();
    }
  }

  document.querySelectorAll('.tab-btn, .tab-link').forEach((el) => {
    el.addEventListener('click', (e) => {
      const tab = el.getAttribute('data-tab');
      if (tab) {
        e.preventDefault();
        switchTab(tab);
      }
    });
  });

  function initMap() {
    map = L.map('ecuador-map').setView([-1.6, -78.5], 6);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    markersCluster = L.markerClusterGroup();
    map.addLayer(markersCluster);
  }

  function populateCantons(provSelectId, cantonSelectId, emptyLabel) {
    const provId = Number(document.getElementById(provSelectId)?.value || 0);
    const cantonSelect = document.getElementById(cantonSelectId);
    if (!cantonSelect) return;
    cantonSelect.innerHTML = `<option value="">${emptyLabel}</option>`;
    const prov = provincesData.find((p) => Number(p.id) === provId);
    (prov?.cantons || []).forEach((c) => {
      const opt = document.createElement('option');
      opt.value = String(c.id);
      opt.textContent = c.name;
      cantonSelect.appendChild(opt);
    });
  }

  async function loadLocations() {
    const { provinces } = await apiFetch('/api/public/locations');
    provincesData = provinces || [];
    ['filter-province', 'report-province', 'apply-province'].forEach((id) => {
      const el = document.getElementById(id);
      if (!el) return;
      provincesData.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = String(p.id);
        opt.textContent = p.name;
        el.appendChild(opt);
      });
    });

    document.getElementById('filter-province')?.addEventListener('change', () => {
      populateCantons('filter-province', 'filter-canton', 'Todos');
      loadCenters();
    });
    document.getElementById('filter-canton')?.addEventListener('change', loadCenters);
    document.getElementById('filter-urgency')?.addEventListener('change', loadCenters);
    document.getElementById('report-province')?.addEventListener('change', () => populateCantons('report-province', 'report-canton', 'Cantón (opcional)'));
    document.getElementById('apply-province')?.addEventListener('change', () => populateCantons('apply-province', 'apply-canton', 'Selecciona cantón'));
  }

  function urgencyTextClass(u) {
    if (u === 'critica') return 'text-red-700 font-semibold';
    if (u === 'alta') return 'text-amber-700 font-semibold';
    if (u === 'cubierta') return 'text-emerald-700 font-medium';
    return 'text-stone-700 font-medium';
  }

  function statusTextClass(s) {
    if (s === 'activo') return 'text-emerald-700 font-semibold';
    if (s === 'saturado') return 'text-amber-700 font-semibold';
    return 'text-red-700 font-semibold';
  }

  async function openCenterDrawer(slug) {
    const backdrop = document.getElementById('center-drawer-backdrop');
    const drawer = document.getElementById('center-drawer');
    const body = document.getElementById('drawer-body');
    backdrop?.classList.remove('hidden');
    drawer?.classList.remove('hidden');
    document.getElementById('drawer-title').textContent = 'Cargando ficha verificada...';
    document.getElementById('drawer-subtitle').textContent = '';
    body.innerHTML = '<p class="text-xs text-stone-500">Consultando necesidades y avances recientes...</p>';

    try {
      const { center } = await apiFetch(`/api/public/centers/${encodeURIComponent(slug)}`);
      document.getElementById('drawer-title').textContent = center.name;
      document.getElementById('drawer-subtitle').textContent = `${center.province?.name || ''} · ${center.canton?.name || ''} · ${center.entity_type}`;

      const shareUrl = `${window.location.origin}/centro/${encodeURIComponent(center.slug)}`;
      const shareText = `Centro verificado en ayudaecuador.online: ${center.name} (${center.canton?.name || ''})`;
      const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${center.latitude},${center.longitude}`)}`;

      const needsRows = (center.needs || []).map((n) => `
        <tr class="border-b border-stone-100">
          <td class="py-2 pr-2 font-medium text-stone-900">${escapeHtml(n.item_name)}</td>
          <td class="py-2 pr-2 text-stone-600">${escapeHtml(n.category)}</td>
          <td class="py-2 pr-2 ${urgencyTextClass(n.urgency)}">${escapeHtml(n.urgency)}</td>
          <td class="py-2 text-right font-mono tabular-nums text-stone-700">${escapeHtml(n.quantity_needed || 's/d')}</td>
        </tr>`).join('');

      const updatesHtml = (center.updates || []).map((u) => `
        <div class="py-2.5 border-b border-stone-100 space-y-1">
          <div class="text-xs text-stone-500">${escapeHtml(u.update_type)} · ${escapeHtml((u.created_at || '').slice(0, 16))}</div>
          <p class="text-xs text-stone-800">${escapeHtml(u.message)}</p>
          ${u.photo_path ? `<img src="${escapeHtml(u.photo_path)}" alt="Avance de centro" class="mt-1.5 rounded-lg border border-stone-200 max-h-40 object-cover">` : ''}
        </div>`).join('') || '<p class="text-xs text-stone-500">Sin avances publicados aún.</p>';

      body.innerHTML = `
        <div class="space-y-2 border-b border-stone-200 pb-4 text-xs">
          <div><span class="text-stone-500">Estado operativo:</span> <span class="${statusTextClass(center.operational_status)}">${escapeHtml(center.operational_status)}</span></div>
          <div><span class="text-stone-500">Dirección:</span> <span class="text-stone-900">${escapeHtml(center.address_line)}</span></div>
          <div><span class="text-stone-500">Horario:</span> <span class="text-stone-900">${escapeHtml(center.operating_hours || 'Por confirmar')}</span></div>
          ${center.public_contact_phone ? `<div><span class="text-stone-500">Teléfono público:</span> <span class="font-mono text-stone-900">${escapeHtml(center.public_contact_phone)}</span></div>` : ''}
          <div class="flex flex-wrap gap-2 pt-2">
            <a href="${mapsUrl}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-semibold">Cómo llegar (Maps)</a>
            <a href="https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg border border-stone-300 font-semibold text-emerald-700">WhatsApp</a>
            <a href="https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg border border-stone-300 font-semibold text-sky-700">Telegram</a>
            <a href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg border border-stone-300 font-semibold text-stone-800">X</a>
          </div>
        </div>
        <div class="space-y-2">
          <h3 class="text-xs font-bold text-stone-900">Necesidades registradas</h3>
          ${needsRows ? `<table class="w-full text-xs text-left"><tbody>${needsRows}</tbody></table>` : '<p class="text-xs text-stone-500">Sin necesidades registradas.</p>'}
        </div>
        <div class="space-y-2">
          <h3 class="text-xs font-bold text-stone-900">Bitácora de entregas y avisos</h3>
          ${updatesHtml}
        </div>`;
    } catch (e) {
      body.innerHTML = `<p class="text-xs text-red-700">${escapeHtml(e.message)}</p>`;
    }
  }

  function closeCenterDrawer() {
    document.getElementById('center-drawer-backdrop')?.classList.add('hidden');
    document.getElementById('center-drawer')?.classList.add('hidden');
  }

  document.getElementById('btn-close-drawer')?.addEventListener('click', closeCenterDrawer);
  document.getElementById('center-drawer-backdrop')?.addEventListener('click', closeCenterDrawer);

  function updateMetrics(centers) {
    const activeCount = centers.filter((c) => c.operational_status === 'activo').length;
    const criticalCount = centers.reduce((acc, c) => acc + (c.needs || []).filter((n) => n.urgency === 'critica').length, 0);
    const provSet = new Set(centers.map((c) => c.province_id));

    document.getElementById('metric-centers').textContent = String(centers.length);
    document.getElementById('metric-active').textContent = String(activeCount);
    document.getElementById('metric-critical').textContent = String(criticalCount);
    document.getElementById('metric-provinces').textContent = String(provSet.size);
    document.getElementById('centers-count').textContent = String(centers.length);
  }

  async function loadCenters() {
    const params = new URLSearchParams();
    const prov = document.getElementById('filter-province')?.value;
    const canton = document.getElementById('filter-canton')?.value;
    const urg = document.getElementById('filter-urgency')?.value;
    if (prov) params.set('province_id', prov);
    if (canton) params.set('canton_id', canton);
    if (selectedCategory) params.set('category', selectedCategory);
    if (urg) params.set('urgency', urg);

    const data = await apiFetch(`/api/public/centers?${params.toString()}`);
    currentCenters = data.centers || [];
    updateMetrics(currentCenters);
    renderIntelligenceCharts(currentCenters);

    const nowLabel = new Date().toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    document.getElementById('live-sync-label').textContent = `Actualizado ${nowLabel}`;

    const list = document.getElementById('centers-list');
    const tbody = document.getElementById('centers-table-body');
    list.innerHTML = '';
    tbody.innerHTML = '';
    markersCluster.clearLayers();

    if (currentCenters.length === 0) {
      list.innerHTML = '<div class="bg-white border border-stone-200 rounded-xl p-5 text-xs text-stone-500">No hay centros verificados con estos filtros. Prueba limpiando categoría o provincia.</div>';
      tbody.innerHTML = '<tr><td colspan="6" class="py-6 px-4 text-center text-stone-500">Sin centros verificados que coincidan.</td></tr>';
      return;
    }

    currentCenters.forEach((c) => {
      const topNeed = (c.needs || [])[0];
      const needsLine = (c.needs || [])
        .slice(0, 3)
        .map((n) => `${n.item_name} (${n.urgency})`)
        .join(' · ');

      const card = document.createElement('article');
      card.className = 'bg-white border border-stone-200 rounded-xl p-4 hover:border-stone-400 transition-colors cursor-pointer space-y-1.5';
      card.innerHTML = `
        <div class="flex items-center justify-between gap-2 text-xs text-stone-500">
          <span>${escapeHtml(c.province?.name)} · ${escapeHtml(c.canton?.name)}</span>
          <span class="${statusTextClass(c.operational_status)}">${escapeHtml(c.operational_status)}</span>
        </div>
        <h3 class="font-bold text-sm text-stone-950">${escapeHtml(c.name)}</h3>
        <div class="text-xs text-stone-600">${escapeHtml(c.address_line)}</div>
        <div class="text-xs text-stone-700 pt-1">${escapeHtml(needsLine || 'Sin necesidades urgentes listadas')}</div>
      `;
      card.addEventListener('click', () => openCenterDrawer(c.slug));
      list.appendChild(card);

      const tr = document.createElement('tr');
      tr.className = 'hover:bg-stone-50';
      tr.innerHTML = `
        <td class="py-3 px-4 font-semibold text-stone-950">${escapeHtml(c.name)}</td>
        <td class="py-3 px-4 text-stone-600">${escapeHtml(c.province?.name)} · ${escapeHtml(c.canton?.name)}</td>
        <td class="py-3 px-4 ${statusTextClass(c.operational_status)}">${escapeHtml(c.operational_status)}</td>
        <td class="py-3 px-4 ${topNeed ? urgencyTextClass(topNeed.urgency) : 'text-stone-500'}">${topNeed ? escapeHtml(`${topNeed.item_name} (${topNeed.urgency})`) : 'Sin urgencias'}</td>
        <td class="py-3 px-4 text-stone-600">${escapeHtml(c.operating_hours || 'Por confirmar')}</td>
        <td class="py-3 px-4 text-right"><button type="button" class="text-emerald-700 font-semibold hover:underline">Ver ficha</button></td>
      `;
      tr.querySelector('button')?.addEventListener('click', () => openCenterDrawer(c.slug));
      tbody.appendChild(tr);

      if (c.latitude && c.longitude) {
        const marker = L.marker([Number(c.latitude), Number(c.longitude)]);
        marker.bindPopup(`<strong>${escapeHtml(c.name)}</strong><br>${escapeHtml(c.address_line)}<br><button onclick="window.__openCenter('${escapeHtml(c.slug)}')" style="color:#047857;font-weight:600;margin-top:4px;">Abrir ficha</button>`);
        markersCluster.addLayer(marker);
      }
    });
  }

  function renderIntelligenceCharts(centers) {
    const catContainer = document.getElementById('intel-category-bars');
    const provContainer = document.getElementById('intel-province-bars');
    const clearBtn = document.getElementById('btn-clear-intel-filters');
    if (!catContainer || !provContainer) return;

    const provSelect = document.getElementById('filter-province');
    const hasFilter = Boolean(selectedCategory || provSelect?.value);
    clearBtn?.classList.toggle('hidden', !hasFilter);

    const catLabels = {
      agua: 'Agua segura',
      alimentos: 'Alimentos',
      medicina: 'Medicina e higiene',
      ropa: 'Abrigo y ropa',
      logistica: 'Logística',
      voluntarios: 'Voluntariado',
    };

    const catStats = Object.keys(catLabels).map((cat) => {
      let critica = 0;
      let alta = 0;
      let media = 0;
      centers.forEach((c) => {
        (c.needs || []).forEach((n) => {
          if (n.category === cat && n.urgency !== 'cubierta') {
            if (n.urgency === 'critica') critica += 1;
            else if (n.urgency === 'alta') alta += 1;
            else media += 1;
          }
        });
      });
      return { cat, label: catLabels[cat], critica, alta, media, total: critica + alta + media };
    });

    const maxCat = Math.max(1, ...catStats.map((s) => s.total));
    catContainer.innerHTML = catStats
      .map((s) => {
        const wCrit = (s.critica / maxCat) * 100;
        const wAlta = (s.alta / maxCat) * 100;
        const wMedia = (s.media / maxCat) * 100;
        const active = selectedCategory === s.cat;
        return `
          <button type="button" data-intel-cat="${escapeHtml(s.cat)}" class="w-full text-left rounded-lg p-2 border ${active ? 'border-stone-900 bg-stone-50' : 'border-transparent hover:bg-stone-50'}">
            <div class="flex items-center justify-between text-xs mb-1">
              <span class="font-semibold text-stone-900">${escapeHtml(s.label)}</span>
              <span class="font-mono tabular-nums text-stone-600">${s.critica > 0 ? `<span class="text-red-700 font-semibold mr-2">${s.critica} crít.</span>` : ''}${s.total} ítems</span>
            </div>
            <div class="h-2 w-full rounded-full bg-stone-100 overflow-hidden flex">
              ${wCrit > 0 ? `<div style="width:${wCrit}%" class="h-full bg-red-600"></div>` : ''}
              ${wAlta > 0 ? `<div style="width:${wAlta}%" class="h-full bg-amber-500"></div>` : ''}
              ${wMedia > 0 ? `<div style="width:${wMedia}%" class="h-full bg-stone-400"></div>` : ''}
            </div>
          </button>`;
      })
      .join('');

    catContainer.querySelectorAll('[data-intel-cat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.getAttribute('data-intel-cat') || '';
        const next = selectedCategory === cat ? '' : cat;
        document.querySelector(`.cat-seg[data-cat="${next}"]`)?.click();
      });
    });

    const provMap = {};
    centers.forEach((c) => {
      const pid = String(c.province_id || '');
      const pname = c.province?.name || 'Otra';
      if (!provMap[pid]) provMap[pid] = { id: pid, name: pname, count: 0, crit: 0 };
      provMap[pid].count += 1;
      provMap[pid].crit += (c.needs || []).filter((n) => n.urgency === 'critica').length;
    });
    const provRows = Object.values(provMap).sort((a, b) => b.crit - a.crit || b.count - a.count).slice(0, 6);
    const maxProv = Math.max(1, ...provRows.map((r) => r.crit + r.count));

    provContainer.innerHTML = provRows.length
      ? provRows
          .map((p) => {
            const pct = Math.max(10, Math.round(((p.crit + p.count) / maxProv) * 100));
            const active = provSelect?.value === p.id;
            return `
              <button type="button" data-intel-prov="${escapeHtml(p.id)}" class="w-full text-left rounded-lg p-2 border ${active ? 'border-emerald-700 bg-emerald-50/50' : 'border-transparent hover:bg-stone-50'}">
                <div class="flex items-center justify-between text-xs mb-1">
                  <span class="font-semibold text-stone-950">${escapeHtml(p.name)}</span>
                  <span class="font-mono tabular-nums text-stone-600">${p.count} centros · <span class="${p.crit > 0 ? 'text-red-700 font-semibold' : ''}">${p.crit} crít.</span></span>
                </div>
                <div class="h-2 w-full rounded-full bg-stone-100 overflow-hidden">
                  <div style="width:${pct}%" class="h-full rounded-full ${p.crit >= 2 ? 'bg-stone-900' : 'bg-emerald-700'}"></div>
                </div>
              </button>`;
          })
          .join('')
      : '<p class="text-xs text-stone-500">Sin datos provinciales para el filtro actual.</p>';

    provContainer.querySelectorAll('[data-intel-prov]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!provSelect) return;
        const pid = btn.getAttribute('data-intel-prov') || '';
        provSelect.value = provSelect.value === pid ? '' : pid;
        populateCantons('filter-province', 'filter-canton', 'Todos');
        loadCenters();
      });
    });
  }

  document.getElementById('btn-clear-intel-filters')?.addEventListener('click', () => {
    const provSelect = document.getElementById('filter-province');
    if (provSelect) provSelect.value = '';
    populateCantons('filter-province', 'filter-canton', 'Todos');
    selectedCategory = '';
    document.querySelector('.cat-seg[data-cat=""]')?.click();
  });

  window.__openCenter = (slug) => openCenterDrawer(slug);

  document.querySelectorAll('.cat-seg').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCategory = btn.getAttribute('data-cat') || '';
      document.querySelectorAll('.cat-seg').forEach((b) => {
        const active = (b.getAttribute('data-cat') || '') === selectedCategory;
        b.className = active
          ? 'cat-seg px-3 py-1.5 text-xs font-medium rounded-md bg-white text-stone-950 shadow-sm whitespace-nowrap'
          : 'cat-seg px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap';
      });
      loadCenters();
    });
  });

  document.getElementById('mode-split')?.addEventListener('click', () => {
    viewMode = 'split';
    document.getElementById('directory-split-view')?.classList.remove('hidden');
    document.getElementById('directory-table-view')?.classList.add('hidden');
    document.getElementById('mode-split').className = 'view-mode-btn px-3 py-1.5 text-xs font-medium rounded-md bg-white text-stone-950 shadow-sm whitespace-nowrap';
    document.getElementById('mode-table').className = 'view-mode-btn px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap';
    if (map) setTimeout(() => map.invalidateSize(), 100);
  });

  document.getElementById('mode-table')?.addEventListener('click', () => {
    viewMode = 'table';
    document.getElementById('directory-split-view')?.classList.add('hidden');
    document.getElementById('directory-table-view')?.classList.remove('hidden');
    document.getElementById('mode-table').className = 'view-mode-btn px-3 py-1.5 text-xs font-medium rounded-md bg-white text-stone-950 shadow-sm whitespace-nowrap';
    document.getElementById('mode-split').className = 'view-mode-btn px-3 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-950 whitespace-nowrap';
  });

  function startAutoSync() {
    if (syncTimer) clearInterval(syncTimer);
    if (!autoSyncEnabled) return;
    syncTimer = setInterval(() => {
      if (!document.getElementById('view-directory')?.classList.contains('hidden')) {
        loadCenters();
      }
    }, 30000);
  }

  document.getElementById('btn-toggle-live')?.addEventListener('click', () => {
    autoSyncEnabled = !autoSyncEnabled;
    document.getElementById('btn-toggle-live').textContent = autoSyncEnabled ? 'Auto-sync: 30s' : 'Auto-sync: Pausado';
    startAutoSync();
  });

  // Stepper 3 pasos en Postulación de Centro
  function goToApplyStep(step) {
    document.querySelectorAll('[data-step-panel]').forEach((panel) => {
      panel.classList.toggle('hidden', panel.getAttribute('data-step-panel') !== String(step));
    });
    document.querySelectorAll('.apply-step-ind').forEach((ind) => {
      const active = ind.getAttribute('data-step') === String(step);
      ind.className = active
        ? 'apply-step-ind py-2 px-3 rounded-lg bg-stone-900 text-white font-semibold text-left'
        : 'apply-step-ind py-2 px-3 rounded-lg bg-stone-100 text-stone-600 font-medium text-left';
    });
  }

  document.querySelectorAll('[data-goto-step], .apply-step-ind').forEach((btn) => {
    btn.addEventListener('click', () => {
      const step = btn.getAttribute('data-goto-step') || btn.getAttribute('data-step');
      if (step) goToApplyStep(step);
    });
  });

  async function loadBulletins() {
    const [bData, rData] = await Promise.all([
      apiFetch('/api/public/bulletins'),
      apiFetch('/api/public/citizen-reports'),
    ]);

    const bList = document.getElementById('bulletins-list');
    bList.innerHTML = (bData.bulletins || []).map((b) => `
      <div class="py-3 space-y-1">
        <div class="text-xs text-stone-500">${escapeHtml(b.media_tier)} · ${escapeHtml(b.severity)} · ${escapeHtml(b.author?.organization_name || 'Medio oficial')}</div>
        <div class="font-bold text-sm text-stone-950">${escapeHtml(b.title)}</div>
        <p class="text-xs text-stone-700 leading-relaxed">${escapeHtml(b.body)}</p>
      </div>
    `).join('') || '<p class="text-xs text-stone-500">Sin boletines publicados aún.</p>';

    const rList = document.getElementById('verified-reports-list');
    rList.innerHTML = (rData.verified_reports || []).map((r) => `
      <div class="py-3 space-y-1">
        <div class="text-xs text-stone-500 font-mono">${escapeHtml(r.source_platform)}${r.social_handle ? ' · @' + escapeHtml(r.social_handle) : ''}</div>
        <div class="font-bold text-sm text-stone-950">${escapeHtml(r.title)}</div>
        <p class="text-xs text-stone-700 leading-relaxed">${escapeHtml(r.summary)}</p>
      </div>
    `).join('') || '<p class="text-xs text-stone-500">Sin reportes ciudadanos validados aún.</p>';
  }

  async function renderRoleWorkspace(user) {
    const container = document.getElementById('panel-role-content');
    if (!container) return;

    if (user.role === 'super_admin') {
      const data = await apiFetch('/api/admin/centers?status=pending');
      const pending = data.centers?.data || [];
      container.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h3 class="font-bold text-stone-950">Bandeja de Postulaciones Pendientes (${pending.length})</h3>
          <button id="btn-sync-paquidermus" class="px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-semibold">Sincronizar Paquidermus MCP</button>
        </div>
        <div id="admin-action-msg" class="text-xs font-mono text-stone-700"></div>
        <div class="overflow-x-auto border border-stone-200 rounded-lg">
          <table class="w-full text-left text-xs">
            <thead class="bg-stone-50 border-b border-stone-200 text-stone-500">
              <tr><th class="py-2.5 px-3">Centro</th><th class="py-2.5 px-3">RUC / ID</th><th class="py-2.5 px-3">Provincia</th><th class="py-2.5 px-3 text-right">Acciones</th></tr>
            </thead>
            <tbody class="divide-y divide-stone-100">
              ${pending.map((c) => `
                <tr>
                  <td class="py-2.5 px-3 font-semibold text-stone-950">${escapeHtml(c.name)}</td>
                  <td class="py-2.5 px-3 font-mono">${escapeHtml(c.ruc_or_id)}</td>
                  <td class="py-2.5 px-3 text-stone-600">${escapeHtml(c.province?.name || '')}</td>
                  <td class="py-2.5 px-3 text-right space-x-1">
                    <a href="/api/admin/centers/${c.id}/support-document" target="_blank" class="px-2 py-1 rounded border border-stone-300">Respaldo</a>
                    <button data-sri="${c.id}" class="btn-sri px-2 py-1 rounded border border-stone-300">SRI</button>
                    <button data-triage="${c.id}" class="btn-triage px-2 py-1 rounded border border-stone-300">IA Triaje</button>
                    <button data-verify="${c.id}" class="btn-verify px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold">Verificar</button>
                  </td>
                </tr>`).join('') || '<tr><td colspan="4" class="py-4 px-3 text-center text-stone-500">Sin postulaciones pendientes.</td></tr>'}
            </tbody>
          </table>
        </div>`;

      container.querySelector('#btn-sync-paquidermus')?.addEventListener('click', async () => {
        const res = await apiFetch('/api/admin/integrations/paquidermus/sync', { method: 'POST' });
        container.querySelector('#admin-action-msg').textContent = JSON.stringify(res);
      });
      container.querySelectorAll('.btn-sri').forEach((b) => b.addEventListener('click', async () => {
        const res = await apiFetch(`/api/admin/centers/${b.getAttribute('data-sri')}/verify-sri`, { method: 'POST' });
        container.querySelector('#admin-action-msg').textContent = JSON.stringify(res.sri_verification);
      }));
      container.querySelectorAll('.btn-triage').forEach((b) => b.addEventListener('click', async () => {
        const res = await apiFetch(`/api/admin/centers/${b.getAttribute('data-triage')}/ai-triage`, { method: 'POST' });
        container.querySelector('#admin-action-msg').textContent = JSON.stringify(res.ai_triage);
      }));
      container.querySelectorAll('.btn-verify').forEach((b) => b.addEventListener('click', async () => {
        const res = await apiFetch(`/api/admin/centers/${b.getAttribute('data-verify')}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decision: 'verify', notes: 'Verificado desde SiteDeck operativo.' }),
        });
        container.querySelector('#admin-action-msg').textContent = `Centro verificado. Admin creado: ${res.provisioned_center_admin?.email || ''}`;
        renderRoleWorkspace(user);
      }));
      return;
    }

    if (user.role === 'official_media') {
      const data = await apiFetch('/api/media/citizen-reports?status=pending_review');
      const reports = data.reports?.data || [];
      container.innerHTML = `
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form id="form-publish-bulletin" class="border border-stone-200 rounded-xl p-4 space-y-2.5">
            <h3 class="font-bold text-stone-950">Publicar Boletín (${escapeHtml(user.media_tier)})</h3>
            <input name="title" required placeholder="Título del boletín" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs">
            <textarea name="body" required rows="3" placeholder="Contenido verificado" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"></textarea>
            <select name="severity" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs bg-white">
              <option value="informativo">Informativo</option>
              <option value="alerta">Alerta</option>
              <option value="urgente">Urgente</option>
            </select>
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold">Publicar Boletín</button>
          </form>
          <div class="border border-stone-200 rounded-xl p-4 space-y-2.5">
            <h3 class="font-bold text-stone-950">Reportes y Links Sociales Pendientes (${reports.length})</h3>
            ${reports.map((r) => `
              <div class="border-b border-stone-100 pb-2.5 text-xs space-y-1">
                <div class="font-semibold text-stone-900">${escapeHtml(r.title)} · <span class="font-mono text-stone-500">${escapeHtml(r.source_platform)}</span></div>
                <div class="flex gap-2">
                  <button data-approve-report="${r.id}" class="btn-approve-report px-2.5 py-1 rounded bg-emerald-700 text-white font-semibold">Aprobar</button>
                  <button data-reject-report="${r.id}" class="btn-reject-report px-2.5 py-1 rounded bg-stone-200 text-stone-800">Descartar</button>
                </div>
              </div>`).join('') || '<p class="text-xs text-stone-500">Cola limpia.</p>'}
          </div>
        </div>`;

      container.querySelector('#form-publish-bulletin')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        await apiFetch('/api/media/bulletins', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(Object.fromEntries(new FormData(ev.currentTarget).entries())),
        });
        ev.currentTarget.reset();
        loadBulletins();
      });
      container.querySelectorAll('.btn-approve-report').forEach((b) => b.addEventListener('click', async () => {
        await apiFetch(`/api/media/citizen-reports/${b.getAttribute('data-approve-report')}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'verify_publish', notes: 'Validado por medio oficial.' }),
        });
        renderRoleWorkspace(user);
      }));
      container.querySelectorAll('.btn-reject-report').forEach((b) => b.addEventListener('click', async () => {
        await apiFetch(`/api/media/citizen-reports/${b.getAttribute('data-reject-report')}/review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'reject', notes: 'No verificable.' }),
        });
        renderRoleWorkspace(user);
      }));
      return;
    }

    const centerRes = await apiFetch('/api/center/profile');
    const center = centerRes.center;
    container.innerHTML = `
      <div class="space-y-4">
        <div class="font-bold text-stone-950">Centro: ${escapeHtml(center.name)} · <span class="${statusTextClass(center.operational_status)}">${escapeHtml(center.operational_status)}</span></div>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
          <form id="form-add-need" class="border border-stone-200 rounded-xl p-4 space-y-2.5">
            <h4 class="font-bold text-xs text-stone-900">Registrar Necesidad</h4>
            <select name="category" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs bg-white">
              <option value="agua">Agua</option>
              <option value="alimentos">Alimentos</option>
              <option value="medicina">Medicina</option>
              <option value="ropa">Ropa</option>
              <option value="voluntarios">Voluntarios</option>
              <option value="logistica">Logística</option>
            </select>
            <input name="item_name" required placeholder="Insumo (ej: Agua embotellada)" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs">
            <select name="urgency" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs bg-white">
              <option value="critica">Crítica</option>
              <option value="alta">Alta</option>
              <option value="media">Media</option>
              <option value="cubierta">Cubierta</option>
            </select>
            <input name="quantity_needed" placeholder="Cantidad (ej: 200 litros)" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs">
            <button type="submit" class="px-4 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold">Guardar Necesidad</button>
          </form>
          <form id="form-add-update" class="border border-stone-200 rounded-xl p-4 space-y-2.5" enctype="multipart/form-data">
            <h4 class="font-bold text-xs text-stone-900">Publicar Avance Operativo</h4>
            <select name="update_type" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs bg-white">
              <option value="recepcion">Recepción de ayuda</option>
              <option value="entrega">Entrega en territorio</option>
              <option value="aviso_operativo">Aviso operativo</option>
            </select>
            <textarea name="message" required rows="2" placeholder="Detalle transparente del avance" class="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs"></textarea>
            <input name="photo" type="file" accept=".jpg,.jpeg,.png,.webp" class="w-full text-xs">
            <button type="submit" class="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold">Publicar Avance</button>
          </form>
        </div>
      </div>`;

    container.querySelector('#form-add-need')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await apiFetch('/api/center/needs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(ev.currentTarget).entries())),
      });
      ev.currentTarget.reset();
      loadCenters();
    });

    container.querySelector('#form-add-update')?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      await apiFetch('/api/center/updates', {
        method: 'POST',
        body: new FormData(ev.currentTarget),
      });
      ev.currentTarget.reset();
    });
  }

  document.getElementById('btn-ai-match')?.addEventListener('click', async () => {
    const query = document.getElementById('ai-donor-query')?.value.trim();
    const box = document.getElementById('ai-match-result');
    if (!query || query.length < 3) return;
    box.classList.remove('hidden');
    box.textContent = 'Analizando centros verificados...';
    try {
      const prov = document.getElementById('filter-province')?.value;
      const res = await apiFetch('/api/public/ai/citizen-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, province_id: prov ? Number(prov) : null }),
      });
      box.innerHTML = `<div><strong>Recomendación verificada:</strong> ${escapeHtml(res.answer)}</div><div class="text-emerald-800">${escapeHtml(res.tips || '')}</div>`;
    } catch (e) {
      box.textContent = e.message;
    }
  });

  document.getElementById('form-citizen-report')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const msg = document.getElementById('citizen-report-msg');
    const payload = Object.fromEntries(new FormData(form).entries());
    if (!payload.province_id) delete payload.province_id;
    if (!payload.canton_id) delete payload.canton_id;
    if (!payload.source_url) delete payload.source_url;
    try {
      const res = await apiFetch('/api/public/citizen-reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      msg.className = 'text-xs text-emerald-700 font-semibold';
      msg.textContent = `${res.message} (Plataforma detectada: ${res.detected_platform})`;
      form.reset();
    } catch (e) {
      msg.className = 'text-xs text-red-700 font-semibold';
      msg.textContent = e.message;
    }
  });

  document.getElementById('form-apply-center')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const msg = document.getElementById('apply-center-msg');
    try {
      const res = await apiFetch('/api/public/center-requests', {
        method: 'POST',
        body: new FormData(form),
      });
      msg.className = 'text-xs text-emerald-700 font-semibold';
      msg.textContent = `${res.message} Referencia: ${res.reference_uuid}`;
      form.reset();
      goToApplyStep(1);
    } catch (e) {
      msg.className = 'text-xs text-red-700 font-semibold';
      msg.textContent = e.message;
    }
  });

  async function loadCurrentUser() {
    try {
      const { user } = await apiFetch('/api/auth/me');
      document.getElementById('panel-login-box').classList.add('hidden');
      document.getElementById('panel-workspace').classList.remove('hidden');
      document.getElementById('panel-user-name').textContent = user.full_name;
      document.getElementById('panel-user-role').textContent = `Rol: ${user.role}${user.media_tier ? ' · Capa: ' + user.media_tier : ''}`;
      await renderRoleWorkspace(user);
    } catch {
      document.getElementById('panel-login-box').classList.remove('hidden');
      document.getElementById('panel-workspace').classList.add('hidden');
    }
  }

  document.getElementById('form-login')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const msg = document.getElementById('login-msg');
    msg.textContent = '';
    try {
      await apiFetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(new FormData(ev.currentTarget).entries())),
      });
      await loadCurrentUser();
    } catch (e) {
      msg.textContent = e.message;
    }
  });

  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    await loadCurrentUser();
  });

  document.getElementById('btn-refresh-centers')?.addEventListener('click', loadCenters);

  const lopdpBackdrop = document.getElementById('lopdp-modal-backdrop');
  document.querySelectorAll('[data-open-lopdp]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      lopdpBackdrop?.classList.remove('hidden');
    });
  });
  document.getElementById('btn-close-lopdp')?.addEventListener('click', () => {
    lopdpBackdrop?.classList.add('hidden');
  });
  lopdpBackdrop?.addEventListener('click', (e) => {
    if (e.target === lopdpBackdrop) {
      lopdpBackdrop.classList.add('hidden');
    }
  });
  document.getElementById('form-lopdp-arco')?.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const msg = document.getElementById('lopdp-arco-msg');
    const payload = Object.fromEntries(new FormData(form).entries());
    payload.lopdp_consent_accepted = Boolean(form.querySelector('[name="lopdp_consent_accepted"]')?.checked);
    if (!payload.reference_uuid) delete payload.reference_uuid;
    try {
      const res = await apiFetch('/api/public/lopdp/arco-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      msg.className = 'text-xs text-emerald-700 font-semibold';
      msg.textContent = `Folio ${res.folio}: ${res.message}`;
      form.reset();
    } catch (e) {
      msg.className = 'text-xs text-red-700 font-semibold';
      msg.textContent = e.message;
    }
  });

  initMap();
  loadLocations().then(() => {
    loadCenters();
    startAutoSync();
  });

  if (window.__INITIAL_CENTER_SLUG__) {
    openCenterDrawer(window.__INITIAL_CENTER_SLUG__);
  } else if (window.__OPEN_PANEL__) {
    switchTab('panel');
  }
})();
