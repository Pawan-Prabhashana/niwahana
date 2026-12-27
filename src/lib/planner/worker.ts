/// <reference lib="webworker" />
import { answer, type WorkerRequest } from './answer';

/** Everything slow runs here, so the page never freezes. */
self.onmessage = (e: MessageEvent<WorkerRequest>) => answer(e.data, (m) => self.postMessage(m));
