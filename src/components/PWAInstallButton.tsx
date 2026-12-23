import { useEffect, useState } from 'react';
import { CloudOff } from 'lucide-react';
import { Button, Dialog } from './ui/admin';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function useOnlineStatus(): boolean {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return isOnline;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled) return null;

  if (deferredPrompt) {
    return (
      <button
        type="button"
        onClick={async () => {
          await deferredPrompt.prompt();
          const { outcome } = await deferredPrompt.userChoice;
          if (outcome === 'accepted') {
            setIsInstalled(true);
            setDeferredPrompt(null);
          }
        }}
        className="pub-link"
      >
        Instalar en este equipo
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" className="pub-link" onClick={() => setShowIOSGuide(true)}>Instalar en este equipo</button>
        <Dialog open={showIOSGuide} onClose={() => setShowIOSGuide(false)} title="Instalar en iPhone o iPad" width="28rem" footer={<Button onClick={() => setShowIOSGuide(false)}>Entendido</Button>}>
          <ol className="grid gap-3 list-decimal pl-6">
            <li>Toca <strong>Compartir</strong> en Safari.</li>
            <li>Elige <strong>Agregar a pantalla de inicio</strong>.</li>
            <li>Los datos verificados quedan guardados para usarlos sin señal.</li>
          </ol>
        </Dialog>
      </>
    );
  }

  return null;
}

export function OfflineBanner() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <p role="status" className="adm-offline">
      <CloudOff size={22} aria-hidden="true" />
      <span>Sin conexión. Ves los datos guardados en este equipo; lo que envíes saldrá al volver la señal.</span>
    </p>
  );
}
