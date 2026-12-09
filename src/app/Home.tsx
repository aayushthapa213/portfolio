import { lazy, Suspense } from 'react';
import { Landing, type LiveKiriProps } from '../features/landing/Landing.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';

// three, R3F and drei live behind this import and nowhere else in the landing.
const KiriCanvas = lazy(() => import('../experience/landing/KiriCanvas.tsx'));

function LiveKiri({ host, onReady, onFail }: LiveKiriProps) {
  return (
    <ErrorBoundary onError={onFail}>
      <Suspense fallback={null}>
        <KiriCanvas host={host} onReady={onReady} onLost={onFail} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function Home() {
  return <Landing Live={LiveKiri} />;
}
