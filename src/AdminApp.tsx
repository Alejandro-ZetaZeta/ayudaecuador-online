import { useEffect } from 'react';
import App from './App.tsx';
import ToastHost from './components/ToastHost';
import './index.css';

/** Panel: visitantes y equipo. Sus estilos no pesan en la app pública. */
export default function AdminApp() {
  useEffect(() => {
    document.title = 'Panel de información | ayudaecuador.online';
  }, []);
  return <><App /><ToastHost /></>;
}
