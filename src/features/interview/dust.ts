/** A small noise tile for the film grain, as a data URL (the CSP allows data: images). The drifting dust is gone: it read as stars. */
export function grainTile(): string {
  const g = document.createElement('canvas');
  g.width = g.height = 140;
  const c = g.getContext('2d', { willReadFrequently: true }); // kept off the GPU: to read it back from there the page would wait
  if (!c) return '';
  const id = c.createImageData(140, 140);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = Math.random() * 255;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 255;
  }
  c.putImageData(id, 0, 0);
  return g.toDataURL();
}
