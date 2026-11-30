'use client';

import React from 'react';
import { SUGGESTED_SECURITY_QUESTIONS } from '@/lib/inventoryEngine';

export interface SecurityQuestionValue {
  q1: string;
  a1: string;
  q2: string;
  a2: string;
}

/** 2 pertanyaan keamanan: pilih dari saran sistem atau tulis pertanyaan sendiri. */
export function SecurityQuestionFields({
  value,
  onChange,
}: {
  value: SecurityQuestionValue;
  onChange: (v: SecurityQuestionValue) => void;
}) {
  const renderOne = (no: 1 | 2) => {
    const q = no === 1 ? value.q1 : value.q2;
    const a = no === 1 ? value.a1 : value.a2;
    const other = no === 1 ? value.q2 : value.q1;
    return (
      <div className="flex flex-col gap-1.5 rounded-control border border-slate-200 bg-slate-50 p-3">
        <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
          Pertanyaan {no} *
          <input
            type="text"
            list={`sq-suggest-${no}`}
            value={q}
            onChange={(e) => onChange({ ...value, [no === 1 ? 'q1' : 'q2']: e.target.value })}
            placeholder="Pilih saran atau tulis pertanyaan sendiri"
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
            required
          />
          <datalist id={`sq-suggest-${no}`}>
            {SUGGESTED_SECURITY_QUESTIONS.filter((x) => x !== other).map((x) => (
              <option key={x} value={x} />
            ))}
          </datalist>
        </label>
        <div className="flex flex-wrap gap-1">
          {SUGGESTED_SECURITY_QUESTIONS.filter((x) => x !== other)
            .slice(0, 4)
            .map((x) => (
              <button
                key={x}
                type="button"
                onClick={() => onChange({ ...value, [no === 1 ? 'q1' : 'q2']: x })}
                className={`rounded-full border px-2 py-0.5 text-xs font-medium ${
                  q === x ? 'border-primary bg-primary-soft text-brand' : 'border-slate-300 bg-white text-slate-700'
                }`}
              >
                {x}
              </button>
            ))}
        </div>
        <label className="flex flex-col gap-1 text-xs font-bold text-slate-700">
          Jawaban {no} *
          <input
            type="text"
            value={a}
            onChange={(e) => onChange({ ...value, [no === 1 ? 'a1' : 'a2']: e.target.value })}
            autoComplete="off"
            className="min-h-[42px] rounded-control border border-slate-300 bg-white px-3 text-sm font-medium"
            required
          />
        </label>
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2.5">
      {renderOne(1)}
      {renderOne(2)}
      <p className="text-[0.6875rem] text-slate-500">Jawaban tidak membedakan huruf besar/kecil.</p>
    </div>
  );
}
