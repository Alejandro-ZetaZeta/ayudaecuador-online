import { useState } from 'react';
import { Check, Copy, Play, ShieldCheck, X } from 'lucide-react';
import type { IntegrationConnectorSpec } from '../data/tacticalCatalog';

interface ConnectorInspectorModalProps {
  connector: IntegrationConnectorSpec | null;
  onClose: () => void;
}

export default function ConnectorInspectorModal({
  connector,
  onClose,
}: ConnectorInspectorModalProps) {
  const [copied, setCopied] = useState(false);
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

  const handleCopyPayload = async () => {
    await navigator.clipboard.writeText(connector.payloadExample);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[2px] p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Contrato de integración: ${connector.name}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-xl border border-slate-300 bg-white shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-950 text-white flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono text-emerald-300">
              {connector.direction} · {connector.protocol}
            </div>
            <h3 className="text-base font-bold mt-0.5">{connector.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar inspector de conector"
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <p className="text-slate-700 leading-relaxed">{connector.summary}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="text-slate-500 font-medium">Endpoint / Canal</div>
              <div className="font-mono text-slate-950 break-all">{connector.endpoint}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="text-slate-500 font-medium">Autenticación / Alcance</div>
              <div className="text-slate-900 font-medium">{connector.authMode}</div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 p-3.5 space-y-2">
            <div className="font-semibold text-slate-950 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Controles de Seguridad y Extensión Laravel</span>
            </div>
            <ul className="space-y-1 list-disc pl-4 text-slate-700">
              {connector.securityControls.map((ctrl, idx) => (
                <li key={idx}>{ctrl}</li>
              ))}
            </ul>
            <div className="pt-1 font-mono text-[11px] text-slate-600">
              Clase de extensión: <span className="text-slate-950">{connector.extensionHook}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-900">Ejemplo de Contrato / Carga</span>
              <button
                type="button"
                onClick={handleCopyPayload}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
            <pre className="p-3.5 rounded-lg bg-slate-950 text-emerald-300 font-mono text-[11px] overflow-x-auto leading-relaxed">
              {connector.payloadExample}
            </pre>
          </div>

          {canLiveTest && (
            <div className="pt-2 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  Ejecutar prueba real contra el servidor activo
                </span>
                <button
                  type="button"
                  onClick={handleRunLiveTest}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{testing ? 'Probando...' : 'Probar Endpoint Ahora'}</span>
                </button>
              </div>
              {testError && (
                <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800">
                  {testError}
                </div>
              )}
              {testResult && (
                <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-[11px] text-slate-800 max-h-52 overflow-auto">
                  {testResult}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
