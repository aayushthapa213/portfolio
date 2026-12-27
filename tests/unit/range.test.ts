import { describe, expect, it } from 'vitest';
import { serveRange } from '../../worker/range.ts';

const FILE = Uint8Array.from({ length: 100 }, (_, i) => i);
const assets = (type = 'video/mp4', status = 200) => ({
  fetch: async () => new Response(status === 200 ? FILE.slice() : null, { status, headers: { 'content-type': type, etag: '"v1"', 'x-content-type-options': 'nosniff' } }),
});
const get = (headers: Record<string, string> = {}, from = assets()) => serveRange(new Request('https://x.test/videos/demos/a.mp4', { headers }), from);
const bytes = async (r: Response) => [...new Uint8Array(await r.arrayBuffer())];

describe('recordings in pieces, for Safari', () => {
  it.each([
    ['bytes=0-1', 'bytes 0-1/100', [0, 1]],
    ['bytes=97-', 'bytes 97-99/100', [97, 98, 99]],
    ['bytes=-2', 'bytes 98-99/100', [98, 99]],
    ['bytes=98-500', 'bytes 98-99/100', [98, 99]],
  ])('%s', async (range, contentRange, want) => {
    const r = await get({ range });
    expect(r.status).toBe(206);
    expect(r.headers.get('content-range')).toBe(contentRange);
    expect(r.headers.get('content-length')).toBe(String(want.length));
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(await bytes(r)).toEqual(want);
  });

  it.each([{}, { range: 'bytes=0-1,5-6' }, { range: 'bytes=-' }, { range: 'bytes=0-1', 'if-range': '"old"' }])('the whole file for %o', async (headers) => {
    const r = await get(headers as Record<string, string>);
    expect(r.status).toBe(200);
    expect(r.headers.get('accept-ranges')).toBe('bytes');
    expect(await bytes(r)).toHaveLength(100);
  });

  it.each(['bytes=100-', 'bytes=5-2', 'bytes=-0'])('416 for %s', async (range) => {
    const r = await get({ range });
    expect(r.status).toBe(416);
    expect(r.headers.get('content-range')).toBe('bytes */100');
  });

  it('leaves a missing recording (the home page) and a 304 alone', async () => {
    expect((await get({ range: 'bytes=0-1' }, assets('text/html'))).status).toBe(200);
    expect((await get({ range: 'bytes=0-1' }, assets('video/mp4', 304))).status).toBe(304);
  });
});
