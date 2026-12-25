/** UpahKu — isi amplop dalam lembar uang kertas (fungsi murni). */
export const PECAHAN = [100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000] as const;
export type Pecahan = (typeof PECAHAN)[number];

export interface Lembaran {
  lembar: { pecahan: Pecahan; jumlah: number }[];
  /** Di bawah 1.000, jadi berupa uang logam */
  logam: number;
}

/** Jumlah lembar paling sedikit untuk satu amplop. */
export function lembaran(nominal: number): Lembaran {
  let sisa = Math.max(0, nominal);
  const lembar: Lembaran['lembar'] = [];
  for (const pecahan of PECAHAN) {
    const jumlah = Math.floor(sisa / pecahan);
    if (jumlah > 0) lembar.push({ pecahan, jumlah });
    sisa -= jumlah * pecahan;
  }
  return { lembar, logam: sisa };
}

/** Uang yang diambil untuk banyak amplop: dihitung per amplop lalu dijumlahkan, supaya tiap amplop bisa diisi pas. */
export function gabungLembaran(amplop: number[]): Lembaran {
  const jumlah = new Map<Pecahan, number>();
  let logam = 0;
  for (const a of amplop) {
    const l = lembaran(a);
    for (const x of l.lembar) jumlah.set(x.pecahan, (jumlah.get(x.pecahan) ?? 0) + x.jumlah);
    logam += l.logam;
  }
  return { lembar: PECAHAN.filter((p) => jumlah.has(p)).map((pecahan) => ({ pecahan, jumlah: jumlah.get(pecahan)! })), logam };
}
