import { lazy, Suspense } from 'react';
import { Landing, type LiveRobotProps } from '../features/landing/Landing.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';

// three, R3F and drei live behind this import and nowhere else in the landing.
const RobotCanvas = lazy(() => import('../experience/landing/RobotCanvas.tsx'));

function LiveRobot({ host, zone, dock, onReady, onFail }: LiveRobotProps) {
  return (
    <ErrorBoundary onError={onFail}>
      <Suspense fallback={null}>
        <RobotCanvas host={host} zone={zone} dock={dock} onReady={onReady} onLost={onFail} />
      </Suspense>
    </ErrorBoundary>
  );
}

export function Home() {
  return <Landing Live={LiveRobot} />;
}
