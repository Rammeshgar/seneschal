# Ares companion

The EARIS mascot is the user's existing `EARIS_ai_interface_v04.glb` desktop demo asset. A browser-ready copy is included here, with mesh compression decoded locally. All ten animation clips and the eight mouth morph targets are retained. The desktop original is not modified, uploaded, or linked at runtime.

Three.js r160 and its GLTFLoader/BufferGeometryUtils are distributed under the accompanying MIT license. Only their import paths were adjusted to use bundled local modules. The app requires no CDN, decoder worker, WebAssembly permission, or third-party mascot hosting.

Voice services retain their existing consent and privacy behavior. The mascot consumes state labels and playback amplitude locally; it does not acquire microphone permission, send prompts, or approve actions. Mouth animation is audio-reactive or approximate, not phoneme-aligned lip sync.
