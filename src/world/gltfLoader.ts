import type * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js'
import { QA_HOOKS } from '@/state/qa'

/**
 * One place that configures every glTF load in the world (drei useGLTF, labModel, labExterior, landings, elevator, L2, D03, pilot).
 *
 * `npm run build` compresses the models into dist/models (scripts/compress-models.mjs): Draco geometry and KTX2 (Basis) textures.
 * The decoders are self-hosted in dist/decoders/ and only fetched by this module, which lives in the lazy 3D chunk, so the About
 * landing and phones (no 3D) never download them. `vite dev` serves the uncompressed public/models, which need no decoder: the
 * loaders below then sit unused and fetch nothing.
 *
 * Both decoders use the default LoadingManager, so their files count in the Visit-my-lab transit progress (src/world/bootHook.ts).
 * Draco and Basis decode in web workers, off the main thread.
 */

declare const __MODELS_COMPRESSED__: boolean | undefined

/** true in a production build whose models were compressed (vite.config.ts defines it; MODELS_RAW=1 turns it off) */
export const MODELS_COMPRESSED: boolean = typeof __MODELS_COMPRESSED__ !== 'undefined' && __MODELS_COMPRESSED__

const DECODERS = '/decoders/'

let rendererReady: (gl: THREE.WebGLRenderer) => void = () => {}
const renderer = new Promise<THREE.WebGLRenderer>((r) => (rendererReady = r))

/**
 * KTX2Loader needs `detectSupport(renderer)` before it can transcode. glb downloads start before the Canvas exists (D03, the
 * station models' preload), so a texture that arrives early waits here for the renderer instead of throwing.
 */
class DeferredKTX2Loader extends KTX2Loader {
  private supported = false
  setRenderer(gl: THREE.WebGLRenderer): void {
    if (this.supported) return
    this.detectSupport(gl)
    this.supported = true
  }
  // three's GLTFLoader hands embedded KTX2 images to parse(); three-stdlib's (drei useGLTF) goes through load() with a blob URL
  load(...args: Parameters<KTX2Loader['load']>): void {
    if (this.supported) return super.load(...args)
    void renderer.then((gl) => {
      this.setRenderer(gl)
      super.load(...args)
    })
  }
  parse(...args: Parameters<KTX2Loader['parse']>): void {
    if (this.supported) return super.parse(...args)
    void renderer.then((gl) => {
      this.setRenderer(gl)
      super.parse(...args)
    })
  }
}

let draco: DRACOLoader | null = null
let ktx2: DeferredKTX2Loader | null = null

function dracoLoader(): DRACOLoader {
  // wasm decoder (draco_wasm_wrapper.js + draco_decoder.wasm): DRACOLoader picks it whenever WebAssembly exists (every WebGL2 browser)
  if (!draco) draco = new DRACOLoader().setDecoderPath(`${DECODERS}draco/`)
  return draco
}

function ktx2Loader(): DeferredKTX2Loader {
  if (!ktx2) ktx2 = new DeferredKTX2Loader().setTranscoderPath(`${DECODERS}basis/`) as DeferredKTX2Loader
  return ktx2
}

/**
 * Adds the Draco and KTX2 decoders to a GLTFLoader. Also the `extendLoader` callback for drei's useGLTF / useGLTF.preload, whose
 * loader is three-stdlib's GLTFLoader: it calls the decoders exactly like three's (decodeDracoFile, ktx2Loader.load), hence `object`.
 */
export function extendGLTFLoader(loader: object): void {
  const l = loader as GLTFLoader
  l.setDRACOLoader(dracoLoader())
  l.setKTX2Loader(ktx2Loader())
}

export function createGLTFLoader(): GLTFLoader {
  const l = new GLTFLoader()
  extendGLTFLoader(l)
  return l
}

/** Called once from the Canvas `onCreated`: KTX2 learns the GPU's compressed formats; textures waiting for it transcode now. */
export function setLoaderRenderer(gl: THREE.WebGLRenderer): void {
  ktx2Loader().setRenderer(gl)
  rendererReady(gl)
}

// Compressed build: start both decoder downloads (and the wasm compile) as soon as the 3D chunk runs, alongside the first glb
// requests, so they count in the transit progress from the start and are ready before the first model is parsed. Neither needs
// the renderer yet: KTX2 workers are created on the first transcode and read the detected formats then.
if (MODELS_COMPRESSED) {
  dracoLoader().preload()
  void ktx2Loader().init()
}

// test hook (dev, or a build opened with ?qa): tests/compress-measure.mjs times decodes with the same loaders
if (QA_HOOKS) (window as unknown as Record<string, unknown>).__gltf = { createGLTFLoader, MODELS_COMPRESSED }

/** KTX2 texture outside a glb (the L2 galaxy sky). Resolves once the renderer exists. */
export async function loadKTX2(url: string): Promise<THREE.CompressedTexture> {
  const l = ktx2Loader()
  l.setRenderer(await renderer)
  return l.loadAsync(url) as Promise<THREE.CompressedTexture>
}
