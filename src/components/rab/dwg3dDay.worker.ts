import { dayGrid, type DayJob } from './dwg3dDayCalc';

self.onmessage = (e: MessageEvent<DayJob>) => {
  const post = (rays: number, last: boolean) => {
    const g = dayGrid({ ...e.data, rays });
    (self as unknown as Worker).postMessage({ ...(g ?? { id: e.data.id }), last: last || !g }, g ? [g.light.buffer, g.mask.buffer] : []);
    return !!g;
  };
  // Hasil kasar lebih dulu (±1 detik), lalu yang halus.
  if (post(12, false)) post(e.data.rays, true);
};
