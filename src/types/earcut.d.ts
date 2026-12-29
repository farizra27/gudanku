/** Pemecah poligon berlubang bawaan three.js, dipakai tanpa memuat seluruh three.js. */
declare module 'three/src/extras/lib/earcut.js' {
  export default function earcut(data: number[], holeIndices?: number[], dim?: number): number[];
}
