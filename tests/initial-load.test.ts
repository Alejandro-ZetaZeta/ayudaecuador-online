import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');

function resolveModule(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/')
    ? path.join(ROOT, specifier.slice(2))
    : specifier.startsWith('.')
      ? path.resolve(path.dirname(from), specifier)
      : null;
  if (!base) return null;
  const options = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')];
  return options.find((file) => /\.tsx?$/.test(file) && fs.existsSync(file)) ?? null;
}

/** Archivos que el navegador descarga antes de mostrar la portada: solo imports fijos, no los diferidos. */
function eagerModules(entry: string): Set<string> {
  const seen = new Set<string>();
  const pending = [path.join(ROOT, entry)];
  while (pending.length > 0) {
    const file = pending.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const source = fs.readFileSync(file, 'utf8');
    for (const [, clause, specifier] of source.matchAll(/^(?:import|export)\s+([^'";]*?)\s*(?:from\s*)?['"]([^'"]+)['"]/gm)) {
      if (clause.startsWith('type ')) continue;
      const next = resolveModule(file, specifier);
      if (next) pending.push(next);
    }
  }
  return new Set([...seen].map((file) => path.relative(ROOT, file).replaceAll(path.sep, '/')));
}

describe('carga inicial', () => {
  const eager = eagerModules('src/main.tsx');
  const panel = eagerModules('src/App.tsx');

  it('incluye la portada ciudadana y deja el panel aparte', () => {
    assert.ok(eager.has('src/public/PublicApp.tsx'));
    assert.equal(eager.has('src/App.tsx'), false);
    assert.ok(panel.has('src/components/TeamHome.tsx'));
  });

  for (const view of [
    'ActivityTimelineHub',
    'ApiMcpHub',
    'CommunityDocsPage',
    'CommunityRoadmapHub',
    'ConfigurableWidgetDeck',
    'DonorPortalSection',
    'FactCheckDesk',
    'FederatedOpsHub',
    'GovernanceHub',
    'HumanitarianMapDeck',
    'InfrastructureReportsPanel',
    'LndReportBuilder',
    'LndSemanticExplorer',
    'OntologyAtlasHub',
    'PaquidermusAppManager',
    'QuickIntakeHub',
    'ReunificationPhase2Deck',
    'RoleWorkflowGuide',
    'SiteDeckPreview',
    'SourceRepositoryHub',
    'StackLicensesEnvHub',
    'TacticalNewsPanel',
    'UcantoMeshHub',
    'VolunteersHub',
  ]) {
    it(`deja ${view} para cuando se abra su sección`, () => {
      assert.equal(eager.has(`src/components/${view}.tsx`), false, 'está en la portada');
      assert.equal(panel.has(`src/components/${view}.tsx`), false, 'está en la carga inicial del panel');
    });
  }
});
