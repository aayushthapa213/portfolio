/**
 * Static assets answer a Range request with the whole file and a 200, and Safari then refuses to play a video. This
 * cuts the asked-for piece out of that answer. The recordings are under half a megabyte, so holding one in memory is fine.
 * https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests
 */
export async function serveRange(req: Request, assets: { fetch(req: Request): Promise<Response> }): Promise<Response> {
  const full = await assets.fetch(req);
  // A missing recording comes back as the home page: leave that, and every answer that is not a whole file, alone.
  if (full.status !== 200 || !full.headers.get('content-type')?.startsWith('video/')) return full;
  const headers = new Headers(full.headers);
  headers.set('accept-ranges', 'bytes');
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range')?.trim() ?? '');
  // No range, several ranges, or a range of some other version of the file: the whole file is a correct answer.
  const ifRange = req.headers.get('if-range');
  const stale = ifRange !== null && ifRange !== full.headers.get('etag');
  if (req.method !== 'GET' || !range || (!range[1] && !range[2]) || stale) return new Response(full.body, { status: 200, headers });

  const bytes = await full.arrayBuffer();
  const size = bytes.byteLength;
  const [, from = '', to = ''] = range;
  const start = from ? Number(from) : Math.max(0, size - Number(to));
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  headers.delete('content-length');
  if (start >= size || (from && to && Number(to) < start)) {
    headers.set('content-range', `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('content-range', `bytes ${start}-${end}/${size}`);
  headers.set('content-length', String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}
