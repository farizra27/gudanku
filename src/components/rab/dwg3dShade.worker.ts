import { shadeMap, type ShadeJob } from './dwg3dShadeCalc';

self.onmessage = (e: MessageEvent<ShadeJob>) => {
  const m = shadeMap(e.data);
  (self as unknown as Worker).postMessage(m ?? { id: e.data.id }, m ? [m.data.buffer, m.ok.buffer] : []);
};
