import 'react-dom/client';
import { ViteReactSSG } from 'vite-react-ssg';
import { routes, STATIC_PRERENDER_ROUTES } from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', () => {
    const reloadKey = 'ajn_vite_preload_reload';
    if (!sessionStorage.getItem(reloadKey)) {
      sessionStorage.setItem(reloadKey, '1');
      window.location.reload();
    }
  });
}

export const createRoot = ViteReactSSG({
  routes,
  basename: import.meta.env.BASE_URL,
});

export function includedRoutes(): string[] {
  return [...STATIC_PRERENDER_ROUTES, '/404'];
}
