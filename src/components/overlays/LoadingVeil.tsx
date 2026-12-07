/** Covers the stage until the scene has drawn its first frame. */
export function LoadingVeil() {
  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-midnight" role="status">
      <p className="eyebrow">Loading the journey…</p>
    </div>
  );
}
