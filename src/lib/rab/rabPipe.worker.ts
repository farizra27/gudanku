import { runPipeJob, type PipeJob } from './rabPipeJob';

self.onmessage = (e: MessageEvent<PipeJob>) => (self as unknown as Worker).postMessage(runPipeJob(e.data));
