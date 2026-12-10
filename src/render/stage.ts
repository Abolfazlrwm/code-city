import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Material } from 'three';
import { insetShift, NO_INSETS } from './insets.ts';
import type { Insets } from './insets.ts';
import type { QualityProfile } from './look.ts';

/**
 * Called once per animation frame. Return `true` while the callback is still
 * animating so the stage keeps rendering; return `false`/nothing when idle.
 */
export type FrameCallback = (deltaSeconds: number, elapsedSeconds: number) => boolean | undefined;

import { WebGLUnavailableError } from './graphicsError.ts';

export interface StageOptions {
  background?: number;
  /** Upper bound for devicePixelRatio, keeps fill-rate sane on 4K/mobile screens. */
  maxPixelRatio?: number;
}

/** Anti-aliased survey lines on the existing ground plane. Fade an axis out
 * when its cells are subpixel so the horizon stays quiet while orbiting. */
const groundUniforms = {
  uGridColor: { value: new Color(0.018, 0.047, 0.061) },
};

function atlasGround(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0x111b29, roughness: 1, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGridColor = groundUniforms.uGridColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 surveyXZ;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        surveyXZ = (modelMatrix * vec4(position, 1.0)).xz;
      `,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 surveyXZ;
        uniform vec3 uGridColor;
        float surveyLine(vec2 cell) {
          vec2 pixel = max(fwidth(cell), vec2(0.0001));
          vec2 dist = abs(fract(cell + 0.5) - 0.5);
          vec2 ink = (1.0 - smoothstep(vec2(0.0), pixel, dist))
                   * (1.0 - smoothstep(vec2(0.25), vec2(0.8), pixel));
          return max(ink.x, ink.y);
        }
      `,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float minor = surveyLine(surveyXZ / 12.0);
        float major = surveyLine(surveyXZ / 60.0);
        totalEmissiveRadiance += uGridColor * (minor * 0.45 + major * 0.85);
      `,
      );
  };
  material.customProgramCacheKey = () => 'code-city-survey-ground-v1';
  return material;
}

/**
 * Owns the renderer, camera, controls and the render loop. Renders on demand:
 * a frame is drawn only when the camera moves, something requested a render,
 * or a frame callback reports that it is animating.
 */
export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly hemiLight: HemisphereLight;
  readonly sunLight: DirectionalLight;
  readonly ground: Mesh<PlaneGeometry, MeshStandardMaterial>;

  private readonly container: HTMLElement;
  private readonly frameCallbacks = new Set<FrameCallback>();
  private readonly renderedCallbacks = new Set<() => void>();
  private readonly resizeCallbacks = new Set<(width: number, height: number) => void>();
  private readonly viewCallbacks = new Set<() => void>();
  private readonly resizeObserver: ResizeObserver;
  private dirty = true;
  private suspended = false;
  private maxPixelRatio = 2;
  /** Current canvas pixel ratio (lowered under sustained load, raised when idle). */
  private ratio = 1;
  private slowFrames = 0;
  private fastFrames = 0;
  private previousFrame = 0;
  private wasAnimating = false;
  private viewShift = 0;
  private viewDrop = 0;
  /** Panels covering the map's edges (CSS px); the view centres between them. */
  private insets: Insets = NO_INSETS;
  /** Current shift for those panels (CSS px, right and up), easing towards its target. */
  private shift = { x: 0, y: 0 };
  private lastTime = -1;
  private elapsed = 0;
  private contextLost = false;
  /** Shader programs compiling in the background; drawing waits for them. */
  private warming = 0;
  /** The render loop has been allowed to start (after the page's first paint). */
  private started = false;
  private disposed = false;
  private readonly contextListeners = new Set<(available: boolean) => void>();

  constructor(container: HTMLElement, options: StageOptions = {}) {
    this.container = container;
    const background = options.background ?? 0x0b1020;

    try {
      this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch (cause) {
      throw new WebGLUnavailableError('WebGL 2 is not available', { cause });
    }
    this.maxPixelRatio = options.maxPixelRatio ?? 2;
    this.ratio = Math.min(window.devicePixelRatio, this.maxPixelRatio);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.domElement.classList.add('stage-canvas');
    this.renderer.domElement.tabIndex = 0;
    // Mobile GPUs can reclaim the context under memory pressure; three.js
    // restores its own state, the stage pauses and tells the app.
    this.renderer.domElement.addEventListener('webglcontextlost', () => {
      this.contextLost = true;
      for (const listener of this.contextListeners) listener(false);
    });
    this.renderer.domElement.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.dirty = true;
      this.resize();
      for (const listener of this.contextListeners) listener(true);
    });
    container.appendChild(this.renderer.domElement);

    this.scene = new Scene();
    this.scene.background = new Color(background);
    this.scene.fog = new Fog(background, 600, 2400);

    this.camera = new PerspectiveCamera(50, 1, 0.5, 6000);
    this.camera.position.set(160, 140, 200);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 4000;
    this.controls.screenSpacePanning = false;

    this.hemiLight = new HemisphereLight(0xbcd2ff, 0x202436, 1.4);
    this.scene.add(this.hemiLight);
    this.sunLight = new DirectionalLight(0xffe0b8, 2.2);
    this.sunLight.position.set(-0.6, 1, 0.45).multiplyScalar(500);
    this.scene.add(this.sunLight);

    this.ground = new Mesh(new PlaneGeometry(20000, 20000), atlasGround());
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.y = -0.05;
    this.scene.add(this.ground);

    this.resizeObserver = new ResizeObserver(() => {
      this.resize();
    });
    this.resizeObserver.observe(container);
    this.resize();

    // The first frame compiles every shader, which can take a second on slow
    // GPUs. Let the page paint its interface first, then start drawing.
    requestAnimationFrame(() => {
      setTimeout(() => {
        this.started = true;
        if (!this.suspended && !this.disposed) this.startLoop();
      }, 0);
    });
  }

  private startLoop(): void {
    this.renderer.setAnimationLoop((time: number) => {
      this.tick(time);
    });
  }

  /**
   * Cancel residual damped motion (inertia) of the orbit controls. Without
   * this, switching off auto-rotation leaves a slowly decaying spin that keeps
   * the camera drifting and re-rendering. An undamped update() is the public
   * way to clear the accumulated deltas.
   */
  stopInertia(): void {
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = damping;
  }

  /** Stop even the animation callback while the map is completely covered. */
  setSuspended(suspended: boolean): void {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    this.lastTime = -1;
    this.dirty = true;
    if (suspended) this.renderer.setAnimationLoop(null);
    else if (this.started && !this.disposed) this.startLoop();
  }

  get pixelRatio(): number {
    return this.ratio;
  }

  /** Apply a graphics quality profile: resolution cap and sun shadows. */
  setQuality(profile: QualityProfile): void {
    this.maxPixelRatio = profile.maxPixelRatio;
    this.setPixelRatio(Math.min(window.devicePixelRatio, profile.maxPixelRatio));
    const shadows = profile.shadowMap > 0;
    const sun = this.sunLight;
    if (
      this.renderer.shadowMap.enabled !== shadows ||
      (shadows && sun.shadow.mapSize.x !== profile.shadowMap)
    ) {
      this.renderer.shadowMap.enabled = shadows;
      sun.castShadow = shadows;
      this.ground.receiveShadow = shadows;
      sun.shadow.mapSize.set(profile.shadowMap, profile.shadowMap);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      // Shadow support is compiled into the shaders.
      this.scene.traverse((object) => {
        const material = (object as { material?: Material | Material[] }).material;
        for (const item of Array.isArray(material) ? material : material ? [material] : []) {
          item.needsUpdate = true;
        }
      });
    }
    this.dirty = true;
  }

  /** Fit the sun's shadow camera around the cities on stage. */
  setShadowBounds(radius: number, sunDistance: number): void {
    const camera = this.sunLight.shadow.camera;
    camera.left = -radius;
    camera.right = radius;
    camera.top = radius;
    camera.bottom = -radius;
    camera.near = Math.max(1, sunDistance - radius * 2);
    camera.far = sunDistance + radius * 2;
    camera.updateProjectionMatrix();
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = Math.max(0.02, radius / 2500);
    this.dirty = true;
  }

  /** Change the canvas resolution (exports raise it temporarily). */
  setPixelRatio(ratio: number): void {
    if (Math.abs(ratio - this.ratio) < 0.01) return;
    this.ratio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.resize();
  }

  /**
   * Move the rendered image sideways by a share of the width (e.g. 0.18
   * puts the city to the right of a hero text column). 0 clears it.
   */
  setViewShift(fraction: number, drop = 0): void {
    if (this.viewShift === fraction && this.viewDrop === drop) return;
    this.viewShift = fraction;
    this.viewDrop = drop;
    this.applyViewShift();
    this.dirty = true;
  }

  /**
   * Panels cover the map's edges by `insets`: centre the view in the free
   * part between them, easing there unless `animate` is false.
   */
  setViewInsets(insets: Insets, animate = true): void {
    this.insets = insets;
    if (!animate) {
      this.shift = insetShift(insets);
      this.applyViewShift();
    }
    this.dirty = true;
  }

  /** Width of the map the panels leave free (CSS px). */
  get visibleWidth(): number {
    const { width } = this;
    return Math.max(width / 4, width - this.insets.left - this.insets.right);
  }

  /** Height of the map the panels leave free (CSS px). */
  get visibleHeight(): number {
    const { height } = this;
    return Math.max(height / 4, height - this.insets.top - this.insets.bottom);
  }

  /** Ease the panel shift towards its target; true while it is still moving. */
  private easeViewShift(deltaSeconds: number): boolean {
    const target = insetShift(this.insets);
    const shift = this.shift;
    if (shift.x === target.x && shift.y === target.y) return false;
    const step = 1 - Math.exp(-deltaSeconds * 9);
    shift.x += (target.x - shift.x) * step;
    shift.y += (target.y - shift.y) * step;
    if (Math.abs(target.x - shift.x) < 0.5 && Math.abs(target.y - shift.y) < 0.5) {
      this.shift = { ...target };
    }
    this.applyViewShift();
    return true;
  }

  private applyViewShift(): void {
    const { width, height } = this;
    const right = this.viewShift * width + this.shift.x;
    const up = this.shift.y - this.viewDrop * height;
    if (right === 0 && up === 0) {
      this.camera.clearViewOffset();
    } else {
      this.camera.setViewOffset(width, height, -right, up, width, height);
    }
    this.camera.updateProjectionMatrix();
    for (const callback of this.viewCallbacks) callback();
  }

  /**
   * Called when the picture moves without the camera moving (a view shift),
   * so whatever is placed over the canvas can follow. Returns an unsubscribe function.
   */
  onViewChange(callback: () => void): () => void {
    this.viewCallbacks.add(callback);
    return () => {
      this.viewCallbacks.delete(callback);
    };
  }

  /** Ground tone and survey-grid ink (time of day and visual style decide). */
  setGround(color: Color, grid: Color): void {
    this.ground.material.color.copy(color);
    groundUniforms.uGridColor.value.copy(grid);
    this.dirty = true;
  }

  /**
   * Compile the shaders of what was just added without blocking the page
   * (in parallel where the browser has KHR_parallel_shader_compile) and hold
   * back drawing until they are ready, instead of compiling them all in one
   * long frame. Gives up waiting after a few seconds (a lost context, say).
   * Browsers without that extension compile on the first frame, as before.
   */
  warmUp(): void {
    // Without parallel compilation there is nothing to gain (and three.js would warn).
    if (!this.renderer.extensions.has('KHR_parallel_shader_compile')) return;
    this.warming++;
    const ready = this.renderer.compileAsync(this.scene, this.camera).catch(() => undefined);
    const patience = new Promise((resolve) => setTimeout(resolve, 4000));
    void Promise.race([ready, patience]).then(() => {
      this.warming--;
      this.dirty = true;
    });
  }

  /** Ask for a single frame to be rendered on the next animation frame. */
  requestRender(): void {
    this.dirty = true;
  }

  /** Called with false when the WebGL context is lost and true once it is restored. */
  onContextChange(listener: (available: boolean) => void): () => void {
    this.contextListeners.add(listener);
    return () => {
      this.contextListeners.delete(listener);
    };
  }

  /** Register a per-frame callback. Returns an unsubscribe function. */
  onFrame(callback: FrameCallback): () => void {
    this.frameCallbacks.add(callback);
    this.dirty = true;
    return () => {
      this.frameCallbacks.delete(callback);
    };
  }

  /**
   * Called right after each frame is drawn, while the canvas still holds it
   * (for copying frames, e.g. to caption a recording). Returns an unsubscribe function.
   */
  onRendered(callback: () => void): () => void {
    this.renderedCallbacks.add(callback);
    return () => {
      this.renderedCallbacks.delete(callback);
    };
  }

  /** Register a callback for canvas size changes (CSS pixels); called immediately too. */
  onResize(callback: (width: number, height: number) => void): () => void {
    this.resizeCallbacks.add(callback);
    callback(this.width, this.height);
    return () => {
      this.resizeCallbacks.delete(callback);
    };
  }

  get width(): number {
    return Math.max(1, this.container.clientWidth);
  }

  get height(): number {
    return Math.max(1, this.container.clientHeight);
  }

  resize(): void {
    const { width, height } = this;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.applyViewShift();
    for (const callback of this.resizeCallbacks) {
      callback(width, height);
    }
    this.dirty = true;
  }

  /** Render immediately (used before reading pixels for exports). */
  renderNow(): void {
    this.renderer.render(this.scene, this.camera);
    this.dirty = false;
  }

  /**
   * Render the current view once at a higher resolution (its long side
   * `longSide` pixels, within the GPU's limits) and copy it to a 2D canvas.
   * The live canvas returns to its own size right away.
   */
  captureFrame(longSide: number): HTMLCanvasElement {
    const { width, height } = this;
    const gl = this.renderer.getContext();
    const limit = Math.min(
      this.renderer.capabilities.maxTextureSize,
      Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096,
    );
    const ratio = Math.min(longSide, limit) / Math.max(width, height);
    const previous = this.renderer.getPixelRatio();
    // The picture has no panels over it: the city goes back to its middle.
    this.camera.clearViewOffset();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
    const source = this.renderer.domElement;
    const copy = document.createElement('canvas');
    copy.width = source.width;
    copy.height = source.height;
    copy.getContext('2d')?.drawImage(source, 0, 0);
    this.renderer.setPixelRatio(previous);
    this.renderer.setSize(width, height, false);
    this.applyViewShift();
    this.dirty = true;
    return copy;
  }

  /**
   * Render the current view once at exactly `width` × `height` pixels
   * (scaled down within the GPU's limits, aspect kept), for photographs
   * whose shape does not follow the window's.
   */
  captureFrameAt(width: number, height: number): HTMLCanvasElement {
    const gl = this.renderer.getContext();
    const limit = Math.min(
      this.renderer.capabilities.maxTextureSize,
      Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || 4096,
    );
    const scale = Math.min(1, limit / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    const previousRatio = this.renderer.getPixelRatio();
    this.camera.clearViewOffset();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
    const copy = document.createElement('canvas');
    copy.width = w;
    copy.height = h;
    copy.getContext('2d')?.drawImage(this.renderer.domElement, 0, 0);
    this.renderer.setPixelRatio(previousRatio);
    // Restores the canvas size, the aspect ratio and any view shift.
    this.resize();
    return copy;
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.ground.geometry.dispose();
    this.ground.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  /**
   * Dynamic resolution: while frames are being drawn continuously, a slow
   * GPU (under ~35 fps for about a second) gets a lower pixel ratio; a fast
   * one gets it back step by step, up to the quality cap.
   */
  private adaptResolution(time: number): void {
    const interval = time - this.previousFrame;
    this.previousFrame = time;
    if (!this.wasAnimating || interval <= 0 || interval > 250) return;
    if (interval > 28) {
      this.slowFrames++;
      this.fastFrames = 0;
    } else if (interval < 17) {
      this.fastFrames++;
      this.slowFrames = 0;
    }
    const cap = Math.min(window.devicePixelRatio, this.maxPixelRatio);
    if (this.slowFrames > 40 && this.ratio > 0.75) {
      this.slowFrames = 0;
      this.setPixelRatio(Math.max(0.75, this.ratio - 0.25));
    } else if (this.fastFrames > 240 && this.ratio < cap) {
      this.fastFrames = 0;
      this.setPixelRatio(Math.min(cap, this.ratio + 0.25));
    }
  }

  private tick(time: number): void {
    if (this.contextLost) return;
    const deltaSeconds = this.lastTime < 0 ? 0 : Math.min(0.1, (time - this.lastTime) / 1000);
    this.lastTime = time;
    this.elapsed += deltaSeconds;

    let animating = this.controls.update(deltaSeconds);
    if (this.easeViewShift(deltaSeconds)) animating = true;
    this.adaptResolution(time);
    for (const callback of this.frameCallbacks) {
      if (callback(deltaSeconds, this.elapsed) === true) {
        animating = true;
      }
    }
    this.wasAnimating = animating;
    if ((this.dirty || animating) && this.warming === 0) {
      this.renderer.render(this.scene, this.camera);
      this.dirty = false;
      for (const callback of this.renderedCallbacks) callback();
    }
  }
}
