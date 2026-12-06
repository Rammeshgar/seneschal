# Ares companion

The EARIS mascot is the user's existing `EARIS_ai_interface_v04.glb` desktop demo asset. The prior browser-ready character, `ares.glb`, remains unchanged. Its six authored animation clips and eight mouth morph targets are preserved in the extended `ares-atelier.glb`. Neither the user's desktop original nor its project files are modified, uploaded, or linked at runtime.

The Atelier extension was authored in Blender 5.1 using `scripts/build-ares-atelier.py` from the unchanged browser character. It adds 15 authored performances and locally modeled physical interactions: a two-hinge hardback with an animated page, a glass keyboard with active keys, a planning panel with a movable task node, and a review tablet with animated check marks. Arm targets are solved with the original two articulated links and the actual hand joints; the hover gestures have independent root movement. A deterministic build needs only Blender and the existing model, not an external asset service. The optional `--preview` flag saves a working Blender file and isolated frames under `.test-temp`. The app and desktop capture use the same GLB performances rather than generated reference images.

Three.js r160 and its GLTFLoader/BufferGeometryUtils are distributed under the accompanying MIT license. Only their import paths were adjusted to use bundled local modules. The app requires no CDN, decoder worker, WebAssembly permission, or third-party mascot hosting.

Voice services retain their existing consent and privacy behavior. The mascot consumes state labels and playback amplitude locally; it does not acquire microphone permission, send prompts, or approve actions. Mouth animation is audio-reactive or approximate, not phoneme-aligned lip sync.
