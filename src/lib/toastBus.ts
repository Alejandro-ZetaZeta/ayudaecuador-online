export type ToastTone = 'info' | 'success' | 'warning' | 'error';

export interface ToastInput {
  title: string;
  detail?: string;
  tone?: ToastTone;
  durationMs?: number;
}

export interface ToastRecord extends Required<Pick<ToastInput, 'title' | 'tone'>> {
  id: string;
  detail?: string;
  durationMs: number;
}

type Listener = (toasts: ToastRecord[]) => void;

const listeners = new Set<Listener>();
let toasts: ToastRecord[] = [];
let seq = 0;

function emit() {
  for (const listener of listeners) listener(toasts);
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(toasts);
  return () => {
    listeners.delete(listener);
  };
}

export function dismissToast(id: string): void {
  toasts = toasts.filter((toast) => toast.id !== id);
  emit();
}

export function pushToast(input: ToastInput): string {
  const id = `toast-${Date.now()}-${++seq}`;
  const record: ToastRecord = {
    id,
    title: input.title.trim(),
    detail: input.detail?.trim() || undefined,
    tone: input.tone || 'info',
    durationMs: input.durationMs ?? 5600,
  };
  toasts = [...toasts.slice(-4), record];
  emit();
  return id;
}

export async function copyTextWithToast(text: string, successTitle = 'Texto copiado'): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    pushToast({ title: successTitle, tone: 'success' });
    return true;
  } catch {
    pushToast({
      title: 'No se pudo copiar',
      detail: 'El navegador bloqueó el portapapeles. Copia el texto de forma manual.',
      tone: 'error',
    });
    return false;
  }
}
