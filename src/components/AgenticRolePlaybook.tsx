import { useState } from 'react';
import {
  AGENTIC_WORKFLOWS,
  TACTICAL_ROLES,
  type AgenticWorkflowStep,
  type TacticalRoleId,
} from '../data/tacticalCatalog';
import {
  Actions, Button, CopyButton, DataTable, Facts, Fields, List, More, OutLink, Row, Section, SelectField, Status,
} from './ui/admin';

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

const MODE_LABELS: Record<AgenticWorkflowStep['mode'], string> = {
  human_gate: 'Lo decide una persona',
  security_gate: 'Control de seguridad',
  ai_assist: 'La IA prepara un borrador',
  automatic: 'Automático',
};

interface AgenticRolePlaybookProps {
  activeRole: TacticalRoleId;
  onSelectRole: (role: TacticalRoleId) => void;
  onJumpToSection: (
    section: 'sitedeck' | 'ai' | 'integrations' | 'playbook' | 'folders' | 'schema' | 'routes' | 'plan'
  ) => void;
}

export default function AgenticRolePlaybook({
  activeRole,
  onSelectRole,
  onJumpToSection,
}: AgenticRolePlaybookProps) {
  const [selectedWorkflowId, setSelectedWorkflowId] = useState(AGENTIC_WORKFLOWS[0].id);
  const [livePlaybookJson, setLivePlaybookJson] = useState<string | null>(null);
  const [loadingJson, setLoadingJson] = useState(false);

  const roleSpec = TACTICAL_ROLES.find((r) => r.id === activeRole) || TACTICAL_ROLES[0];
  const workflow =
    AGENTIC_WORKFLOWS.find((w) => w.id === selectedWorkflowId) || AGENTIC_WORKFLOWS[0];

  const handleLoadLivePlaybook = async () => {
    setLoadingJson(true);
    try {
      const res = await fetch('/api/v1/agent-playbook.json');
      const data = await res.json();
      setLivePlaybookJson(JSON.stringify(data, null, 2));
    } finally {
      setLoadingJson(false);
    }
  };

  return (
      <Section title="Qué puede hacer cada rol" hint="Vale para personas y para agentes. Un agente propone; una persona aprueba y publica.">
        <Fields>
          <SelectField label="Rol" hint="También cambia tu rol en este panel." value={activeRole} onChange={(e) => onSelectRole(e.target.value as TacticalRoleId)}>
            {TACTICAL_ROLES.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}
          </SelectField>
        </Fields>
        <p>{roleSpec.summary}</p>
        <Facts items={[['Acceso', roleSpec.clearance], ['Límite', roleSpec.scopeLock]]} />
        <div className="adm-fields adm-fields--two" style={{ alignItems: 'start' }}>
          <div className="adm-fields">
            <h3 className="pub-h3">Puede</h3>
            <ul className="list-disc pl-5 space-y-1">{roleSpec.autonomousAllowed.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div className="adm-fields">
            <h3 className="pub-h3">Nunca puede</h3>
            <ul className="list-disc pl-5 space-y-1">{roleSpec.hardGuardrails.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </div>
        <More summary={`Acciones de este rol (${roleSpec.actions.length})`}>
          <List label="Acciones">
            {roleSpec.actions.map((act) => (
              <Row key={act.id} title={act.label} aside={<Status tone={act.humanGateRequired ? 'warn' : 'neutral'}>{act.humanGateRequired ? 'La aprueba una persona' : 'Directa'}</Status>}>
                <Facts
                  items={[
                    ['Dirección', <code key="e" style={{ overflowWrap: 'anywhere' }}>{act.method} {act.endpoint}</code>],
                    ['Antes', act.precondition],
                    ['Después', act.sideEffects.join('; ')],
                  ]}
                />
                {act.targetSection && <div><Button variant="quiet" compact onClick={() => onJumpToSection(act.targetSection!)}>Ir a probarla</Button></div>}
              </Row>
            ))}
          </List>
        </More>
        <More summary="Cómo se reparte el trabajo, paso a paso">
          <Fields>
            <SelectField label="Proceso" value={selectedWorkflowId} onChange={(e) => setSelectedWorkflowId(e.target.value)}>
              {AGENTIC_WORKFLOWS.map((wf) => <option key={wf.id} value={wf.id}>{wf.title}</option>)}
            </SelectField>
          </Fields>
          <Facts items={[['Empieza cuando', workflow.trigger], ['Tiempo esperado', workflow.slaTarget]]} />
          <DataTable
            label={workflow.title}
            rows={workflow.steps}
            rowKey={(s) => String(s.step)}
            columns={[
              { head: 'Paso', cell: (s) => s.step },
              { head: 'Quién', cell: (s) => s.actor },
              { head: 'Qué hace', cell: (s) => s.action },
              { head: 'Tipo', cell: (s) => MODE_LABELS[s.mode] },
              { head: 'Resultado', cell: (s) => <>{s.output}<br /><code style={{ overflowWrap: 'anywhere' }}>{s.endpointOrService}</code></> },
            ]}
          />
        </More>
        <More summary="Estas reglas para un agente (JSON)">
          <Actions>
            <Button variant="quiet" busy={loadingJson} onClick={() => !loadingJson && void handleLoadLivePlaybook()}>{loadingJson ? 'Cargando' : 'Ver aquí'}</Button>
            <OutLink href="/api/v1/agent-playbook.json">Abrir archivo</OutLink>
          </Actions>
          {livePlaybookJson && (
            <>
              <pre className={PRE} style={{ maxHeight: '24rem' }}>{livePlaybookJson}</pre>
              <div><CopyButton value={livePlaybookJson}>Copiar</CopyButton></div>
            </>
          )}
        </More>
      </Section>
  );
}
