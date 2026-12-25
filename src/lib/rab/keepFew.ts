/** Simpan beberapa hasil terakhir menurut kunci; yang paling lama tidak dipakai dibuang. */
export function keepFew<T>(max: number) {
  const m = new Map<string, T>();
  const put = (key: string, v: T): T => {
    m.delete(key);
    m.set(key, v);
    if (m.size > max) m.delete(m.keys().next().value!);
    return v;
  };
  return {
    get: (key: string): T | undefined => {
      const v = m.get(key);
      return v === undefined ? undefined : put(key, v);
    },
    put,
  };
}
