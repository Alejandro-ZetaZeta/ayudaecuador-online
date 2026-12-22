import { useEffect, useState } from 'react';
import { Check, Copy, Download, Printer, QrCode, X } from 'lucide-react';
import type { PreviewCenter } from '../types/sitedeck';

interface QrPosterResponse {
  center_slug: string;
  center_name: string;
  province: string | null;
  canton: string | null;
  address_line: string | null;
  operating_hours: string | null;
  target_url: string;
  short_url: string;
  external_redir_url?: string | null;
  short_code?: string;
  scan_count?: number;
  utm_whatsapp_example: string;
  source: 'internal_plus_redir' | 'internal_engine';
  phase2_excluded: boolean;
  qr_svg: string;
  barcode_svg?: string;
}

interface QrPosterModalProps {
  center: PreviewCenter | null;
  onClose: () => void;
}

function sanitizeSvg(svg: string): string {
  return svg.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+="[^"]*"/gi, '');
}

export default function QrPosterModal({ center, onClose }: QrPosterModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<QrPosterResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!center) {
      setData(null);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/integrations/redir/center-qr/${encodeURIComponent(center.slug)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'No se pudo cargar el cartel QR.');
        return json as QrPosterResponse;
      })
      .then((json) => {
        if (!cancelled) setData(json);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Error al generar el QR del centro.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [center]);

  if (!center) return null;

  const qrImgSrc = data?.qr_svg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(data.qr_svg)}`
    : null;

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      setCopiedKey(null);
    }
  };

  const handleDownloadSvg = (filename: string, svg: string) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cartel QR imprimible del centro verificado"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-[var(--surface-panel)] text-[var(--ink-primary)] rounded-2xl border border-[var(--border-strong)] shadow-2xl overflow-hidden my-6"
      >
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between bg-[var(--surface-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="w-4 h-4 text-[var(--accent-ink)] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold truncate">Cartel QR y código de barras interno</h3>
              <p className="text-[11px] text-[var(--ink-muted)] truncate">
                Redirección activa en /r/ · Respaldo opcional redir.page · Solo Fase 1
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar cartel QR"
            className="nb-btn p-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {loading && (
            <div className="py-12 text-center text-[var(--ink-muted)]">
              Generando enlace corto interno, QR SVG y Code128...
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-800">{error}</div>
          )}

          {!loading && data && (
            <>
              <div className="border border-[var(--border-strong)] rounded-xl p-6 bg-white text-stone-900 text-center space-y-3 print:border-black">
                <div className="text-[11px] font-semibold text-emerald-900">
                  ayudaecuador.online · Centro de Acopio Verificado
                </div>
                <h4 className="text-lg font-bold leading-snug">{center.name}</h4>
                <div className="text-xs text-stone-600">
                  {center.province} · {center.canton} · {center.operating_hours}
                </div>
                <div className="text-xs text-stone-500">{center.address_line}</div>

                {qrImgSrc && (
                  <div className="mx-auto w-48 h-48 flex items-center justify-center border border-stone-300 rounded-lg p-2 bg-white">
                    <img src={qrImgSrc} alt={`Código QR para ${center.name}`} className="w-full h-full object-contain" />
                  </div>
                )}

                {data.barcode_svg && (
                  <div
                    className="mx-auto flex justify-center overflow-hidden [&>svg]:h-12 [&>svg]:w-auto"
                    dangerouslySetInnerHTML={{ __html: sanitizeSvg(data.barcode_svg) }}
                  />
                )}

                <div className="space-y-1">
                  <div className="text-xs font-medium text-stone-700">
                    Escanea para abrir la ficha verificada y necesidades vigentes
                  </div>
                  <div className="font-mono text-xs font-bold text-stone-950 break-all">
                    {data.short_url}
                  </div>
                  {data.external_redir_url && (
                    <div className="font-mono text-[11px] text-emerald-800 break-all">
                      Alias redir.page: {data.external_redir_url}
                    </div>
                  )}
                </div>
                <div className="text-[11px] text-stone-500 pt-2 border-t border-stone-200">
                  Emergencias vitales: ECU 911 · Enlace propio de alta disponibilidad
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] bg-[var(--surface-subtle)] rounded-lg px-3.5 py-2.5">
                <span>
                  Motor:{' '}
                  <strong className="text-[var(--ink-primary)]">
                    {data.source === 'internal_plus_redir'
                      ? 'Interno /r/ + alias redir.page en vivo'
                      : 'Motor interno propio (sin dependencia externa)'}
                  </strong>
                </span>
                <span className="font-mono tabular-nums">Escaneos: {data.scan_count ?? 0}</span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void handleCopy('short', data.short_url)}
                  className="nb-btn inline-flex items-center gap-1.5 px-3 py-2 cursor-pointer"
                >
                  {copiedKey === 'short' ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{copiedKey === 'short' ? 'Copiado' : 'Copiar enlace'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadSvg(`qr-${data.center_slug}.svg`, data.qr_svg)}
                  className="nb-btn inline-flex items-center gap-1.5 px-3 py-2 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>QR SVG</span>
                </button>
                {data.barcode_svg && (
                  <button
                    type="button"
                    onClick={() => handleDownloadSvg(`barcode-${data.center_slug}.svg`, data.barcode_svg!)}
                    className="nb-btn inline-flex items-center gap-1.5 px-3 py-2 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Code128</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="nb-btn nb-btn-primary inline-flex items-center gap-1.5 px-4 py-2 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Imprimir cartel</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
