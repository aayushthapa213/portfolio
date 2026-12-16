import { Component, Suspense } from 'react';

interface Props {
  fallback: React.ReactNode;
  /** Leave loading to the boundary above (which holds the veil up); the fallback is then for a failed file only. */
  suspend?: boolean;
  children: React.ReactNode;
}

/**
 * Local to one model: a missing or broken file shows the fallback and goes no further,
 * so it never reaches the stage boundary that drops the whole visit to 2D.
 */
export class ModelFallback extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    if (this.props.suspend) return this.props.children;
    return <Suspense fallback={this.props.fallback}>{this.props.children}</Suspense>;
  }
}
