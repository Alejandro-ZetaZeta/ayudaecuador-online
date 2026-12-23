import { useState } from 'react';
import { CircleAlert } from 'lucide-react';
import type { IntegrationConnectorSpec } from '../data/tacticalCatalog';
import {
  Button, CopyButton, Dialog, Facts, Notice,
} from './ui/admin';

const PRE = 'bg-[var(--pub-sunken)] p-4 rounded-lg overflow-auto text-sm';

interface ConnectorInspectorModalProps {
  connector: IntegrationConnectorSpec | null;
  onClose: () => void;
}

export default function ConnectorInspectorModal({
  connector,
  onClose,
}: ConnectorInspectorModalProps) {
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  if (!connector) return null;

  const canLiveTest = [
    '/api/public/validate-ecuador-id',
    '/api/v1/public/centers.lnd',
    '/api/v1/public/centers.geojson',
    '/api/integrations/test-hmac',
    '/api/v1/agent-playbook.json',
  ].includes(connector.endpoint);

  const handleRunLiveTest = async () => {
    setTesting(true);
    setTestError(null);
    setTestResult(null);
    try {
      let res: Response;
      if (connector.endpoint === '/api/public/validate-ecuador-id') {
        res = await fetch(connector.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: '1391845201001' }),
        });
      } else if (connector.endpoint === '/api/integrations/test-hmac') {
        res = await fetch(connector.endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventName: 'need.critical_created', centerSlug: 'coliseo-portoviejo-norte' }),
        });
      } else {
        res = await fetch(connector.endpoint);
      }
      const text = await res.text();
      if (!res.ok) {
        setTestError(`HTTP ${res.status}: ${text.slice(0, 300)}`);
        return;
      }
      setTestResult(text.slice(0, 2600));
    } catch {
      setTestError('No se pudo ejecutar la prueba contra el servidor local.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={connector.name}
      width="44rem"
      footer={canLiveTest && <Button busy={testing} onClick={() => !testing && void handleRunLiveTest()}>{testing ? 'Probando' : 'Probar ahora'}</Button>}
    >
      <p>{connector.summary}</p>
      {testError && <Notice tone="danger" icon={CircleAlert} title="La prueba falló" live="alert"><p>{testError}</p></Notice>}
      {testResult && (
        <div className="adm-fields" role="status">
          <h3 className="pub-h3">Respuesta del servidor</h3>
          <pre className={PRE} style={{ maxHeight: '16rem' }}>{testResult}</pre>
        </div>
      )}
      <Facts
        items={[
          ['Dirección', <code key="e" style={{ overflowWrap: 'anywhere' }}>{connector.endpoint}</code>],
          ['Quién puede usarlo', connector.authMode],
          ['Tipo', `${connector.direction}, ${connector.protocol}`],
          ['Clase', <code key="x" style={{ overflowWrap: 'anywhere' }}>{connector.extensionHook}</code>],
        ]}
      />
      <h3 className="pub-h3">Cómo se protege</h3>
      <ul className="list-disc pl-5 space-y-1">{connector.securityControls.map((c) => <li key={c}>{c}</li>)}</ul>
      <h3 className="pub-h3">Ejemplo</h3>
      <pre className={PRE}>{connector.payloadExample}</pre>
      <div><CopyButton value={connector.payloadExample}>Copiar ejemplo</CopyButton></div>
    </Dialog>
  );
}
