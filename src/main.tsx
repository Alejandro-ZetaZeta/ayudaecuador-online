import {createRoot} from 'react-dom/client';
import {UiPreferencesProvider} from './context/UiPreferencesContext.tsx';
import Root from './Root.tsx';

createRoot(document.getElementById('root')!).render(
  <UiPreferencesProvider>
    <Root />
  </UiPreferencesProvider>
);
