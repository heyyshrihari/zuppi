/* tslint:disable */
/* eslint-disable */

export class Engine {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * Ends the session without producing text.
     */
    cancel(): void;
    /**
     * Finalizes the remaining words and ends the session.
     */
    finish(): Array<any>;
    languages(): string[];
    /**
     * Loads an uncompressed `.tzf` pack and the uncompressed Silero VAD `.onnx`.
     */
    constructor(asr: Uint8Array | number[], vad: Uint8Array | number[]);
    /**
     * Feeds 16 kHz mono samples in [-1, 1] and returns the events they caused.
     */
    push(samples: Float32Array | number[]): Array<any>;
    /**
     * Starts a session, discarding any unfinished one.
     */
    start(language: string): void;
}

/**
 * Tells which of a few languages is spoken.
 */
export class LanguageDetector {
    free(): void;
    [Symbol.dispose](): void;
    /**
     * The likeliest of `candidates` in 16 kHz mono samples, its probability among them, and how many seconds of
     * speech that is based on. Null without speech.
     */
    detect(samples: Float32Array | number[], candidates: string[]): any;
    /**
     * Loads the uncompressed `tinylid.bin` and Silero VAD, which leaves pauses and noise out of the decision.
     */
    constructor(model: Uint8Array | number[], vad: Uint8Array | number[]);
}

/**
 * Version of the engine API and of the model formats it reads.
 */
export function engineVersion(): number;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly __wbg_engine_free: (a: number, b: number) => void;
    readonly __wbg_languagedetector_free: (a: number, b: number) => void;
    readonly engineVersion: () => number;
    readonly engine_cancel: (a: number) => void;
    readonly engine_finish: (a: number) => [number, number, number];
    readonly engine_languages: (a: number) => [number, number];
    readonly engine_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly engine_push: (a: number, b: number, c: number) => [number, number, number];
    readonly engine_start: (a: number, b: number, c: number) => [number, number];
    readonly languagedetector_detect: (a: number, b: number, c: number, d: number, e: number) => any;
    readonly languagedetector_new: (a: number, b: number, c: number, d: number) => [number, number, number];
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __externref_drop_slice: (a: number, b: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
