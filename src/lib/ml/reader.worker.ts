/// <reference lib="webworker" />
import { halfToFloat, type Net, run } from './infer';

let ready: Promise<{ net: Net; weights: Float32Array }> | null = null;
const load = () =>
  (ready ??= (async () => {
    const [net, bin] = await Promise.all(['/models/plan-reader.json', '/models/plan-reader.bin'].map(async (u) => {
      const r = await fetch(new URL(u, self.location.origin));
      if (!r.ok) throw new Error('model missing');
      return u.endsWith('.json') ? r.json() : r.arrayBuffer();
    }));
    return { net: net as Net, weights: halfToFloat(new Uint16Array(bin as ArrayBuffer)) };
  })());

self.onmessage = async (e: MessageEvent<{ id: number; input: Float32Array }>) => {
  try {
    const { net, weights } = await load();
    const out = run(net, weights, e.data.input);
    self.postMessage({ id: e.data.id, out }, [out.buffer as ArrayBuffer]);
  } catch {
    ready = null;
    self.postMessage({ id: e.data.id, error: true });
  }
};
