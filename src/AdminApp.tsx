import { useEffect } from 'react';
import App from './App.tsx';
import './index.css';

/** Panel del equipo. Sus estilos no pesan en la app pública. */
export default function AdminApp() {
  useEffect(() => {
    document.title = 'Panel del equipo | ayudaecuador.online';
  }, []);
  return <App />;
}
