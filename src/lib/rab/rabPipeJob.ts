/** Isi Web Worker: jaringan pipa & Cek Denah dihitung di sini supaya klik di Editor DWG tidak menunggu. */
import type { MasterFinishingAsset, RabSiteModel } from '@/types/rab';
import { setFinishAssets } from './rabAssetReg';
import { checkSite, type CheckIssue } from './rabCheck';
import { netKey, pipeNetOf, type PipeNet } from './rabPipeNet';

export type PipeJob = { id: number; site: RabSiteModel; assets?: MasterFinishingAsset[]; want: 'NET' | 'CHECK' };
export type PipeJobDone = { id: number; key: string; net: PipeNet; checks?: CheckIssue[] } | { id: number; error: string };

export function runPipeJob(q: PipeJob): PipeJobDone {
  try {
    if (q.assets) setFinishAssets(q.assets);
    const net = pipeNetOf(q.site);
    return { id: q.id, key: netKey(q.site), net, checks: q.want === 'CHECK' ? checkSite(q.site) : undefined };
  } catch (e) {
    return { id: q.id, error: String(e) };
  }
}
