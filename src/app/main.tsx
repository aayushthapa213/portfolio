import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/global.css';
import { App } from './App.tsx';
import { boot } from './boot.ts';
import { connectNavigation } from './navBridge.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';

const root = document.getElementById('root');
if (!root) throw new Error('#root missing');
boot();
connectNavigation();
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary
      fallback={
        <main className="p-8">
          <h1>Aayush Thapa</h1>
          <p>Something went wrong on this page. Please reload.</p>
          <a href="https://github.com/aayushthapa213">GitHub profile</a>
        </main>
      }
    >
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
