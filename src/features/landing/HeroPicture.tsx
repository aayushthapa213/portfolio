const at = (file: string) => `${import.meta.env.BASE_URL}images/${file}`;

/**
 * The village gate under the range, captured from world2: one frame for wide screens, one for tall. The landing and the
 * loading veil both draw it, and index.html preloads it, with the same orientation switch the world's camera uses.
 */
/** The cave mouth the landing looks out of: a transparent render (tools/blender/env_cave_mouth.py) laid over the village. */
export function CavePicture() {
  return (
    <picture>
      <source media="(orientation: portrait)" srcSet={at('hero-cave-phone.webp')} width={625} height={1042} />
      <img className="hero-mouth" src={at('hero-cave-mouth.webp')} width={1600} height={800} alt="" fetchPriority="high" />
    </picture>
  );
}

export function HeroPicture({ priority = false }: { priority?: boolean }) {
  return (
    <picture>
      <source media="(orientation: portrait)" srcSet={at('hero-village-phone.webp')} width={750} height={1250} />
      <img className="hero-view" src={at('hero-village.webp')} width={1920} height={960} alt="" fetchPriority={priority ? 'high' : 'auto'} />
    </picture>
  );
}
