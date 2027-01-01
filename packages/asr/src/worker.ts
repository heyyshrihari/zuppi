import init, { Engine, LanguageDetector, engineVersion } from '../wasm/tinyasr.js';
import baselineUrl from '../wasm/tinyasr_bg.wasm?url';
import relaxedUrl from '../wasm/tinyasr_relaxed_bg.wasm?url';
import { ModelLoader } from './model-loader';
import { IndexedDbModelStore } from './model-store';
import { bundledUrl } from './registry';
import { supportsRelaxedSimd } from './simd';
import { AsrService } from './service';

const service = new AsrService({
  loader: new ModelLoader({ store: new IndexedDbModelStore(), bundledUrl }),
  post: (response) => self.postMessage(response),
  // Loading the module again returns the one that is already there.
  createEngine: async (asr, vad) => {
    await init({ module_or_path: supportsRelaxedSimd() ? relaxedUrl : baselineUrl });
    return { engine: new Engine(asr, vad), version: engineVersion() };
  },
  createDetector: (model, vad) => Promise.resolve(new LanguageDetector(model, vad)),
});

self.onmessage = (event: MessageEvent<unknown>) => void service.handle(event.data);
