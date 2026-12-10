import {
  BoxGeometry,
  BufferAttribute,
  MeshDepthMaterial,
  MeshStandardMaterial,
  RGBADepthPacking,
} from 'three';
import type { BufferGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Palette } from './look.ts';

/** Uniforms shared with the injected building shader. */
export interface BuildingUniforms {
  readonly uWindowIntensity: { value: number };
  /** Seconds, drives fire flicker. Frozen when the user prefers reduced motion. */
  readonly uTime: { value: number };
  /** Visual style (see PALETTE_INDEX). */
  readonly uPalette: { value: number };
  /** 0 by day, 1 at night. */
  readonly uNight: { value: number };
}

export const PALETTE_INDEX: Readonly<Record<Palette, number>> = {
  standard: 0,
  minimal: 1,
  neon: 2,
  realistic: 3,
  wireframe: 4,
};

/** Height (as a share of the building) where an upper tier may step back. */
export const TIER = 0.72;

/**
 * The same rule as the vertex shader: slender towers get a setback (1) or a
 * tapered crown (2), everything else stays a plain block (0). Warehouses
 * (no windows, negative glow) never do.
 */
export function towerStyle(
  width: number,
  depth: number,
  height: number,
  seed: number,
  glow: number,
): 0 | 1 | 2 {
  if (glow < -0.5 || height / Math.max(0.001, Math.max(width, depth)) <= 2.3) return 0;
  return seed < 0.42 ? 1 : seed < 0.72 ? 2 : 0;
}

/**
 * A unit block split into a lower and an upper tier (attribute aTier). The
 * shader narrows the upper tier per tower: one draw call, many silhouettes.
 */
export function towerGeometry(): BufferGeometry {
  const lower = new BoxGeometry(1, TIER, 1).translate(0, TIER / 2, 0);
  const upper = new BoxGeometry(1, 1 - TIER, 1).translate(0, TIER + (1 - TIER) / 2, 0);
  const merged = mergeGeometries([lower, upper]);
  lower.dispose();
  upper.dispose();
  const count = merged.getAttribute('position').count;
  const tier = new Float32Array(count);
  tier.fill(1, lower.getAttribute('position').count);
  merged.setAttribute('aTier', new BufferAttribute(tier, 1));
  return merged;
}

const SHAPE = /* glsl */ `
#ifdef USE_INSTANCING
  vec3 ccScale = vec3(
    length(instanceMatrix[0].xyz),
    length(instanceMatrix[1].xyz),
    length(instanceMatrix[2].xyz)
  );
#else
  vec3 ccScale = vec3(1.0);
#endif
float ccAspect = ccScale.y / max(0.001, max(ccScale.x, ccScale.z));
float ccStyle = 0.0;
if (aGlow > -0.5 && ccAspect > 2.3) {
  ccStyle = aSeed < 0.42 ? 1.0 : (aSeed < 0.72 ? 2.0 : 0.0);
}
float ccShrink = 1.0;
if (aTier > 0.5) {
  float k = clamp((position.y - ${TIER.toFixed(2)}) / ${(1 - TIER).toFixed(2)}, 0.0, 1.0);
  ccShrink = ccStyle == 1.0 ? 0.68 : (ccStyle == 2.0 ? mix(0.86, 0.52, k) : 1.0);
}
transformed.xz *= ccShrink;
`;

const VERTEX_DECLARATIONS = /* glsl */ `
attribute float aGlow;
attribute float aSeed;
attribute float aDecay;
attribute float aFire;
attribute float aTier;
varying vec3 vFacadePos;
varying vec3 vFacadeNormal;
varying float vGlow;
varying float vSeed;
varying float vDecay;
varying float vFire;
varying float vHeight;
varying vec2 vRoofSize;
varying float vLedge;
`;

const VERTEX_BODY = /* glsl */ `
${SHAPE}
vFacadePos = transformed * ccScale;
vFacadeNormal = normal;
vGlow = aGlow;
vSeed = aSeed;
vDecay = aDecay;
vFire = aFire;
vHeight = ccScale.y;
vRoofSize = ccScale.xz * ccShrink;
vLedge = ccStyle > 0.5 ? ${TIER.toFixed(2)} * ccScale.y : -1.0;
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform float uWindowIntensity;
uniform float uTime;
uniform float uPalette;
uniform float uNight;
varying vec3 vFacadePos;
varying vec3 vFacadeNormal;
varying float vGlow;
varying float vSeed;
varying float vDecay;
varying float vFire;
varying float vHeight;
varying vec2 vRoofSize;
varying float vLedge;

// Hash without sine (Dave Hoskins), stable on mobile GPUs.
float ccHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Thin wandering lines in a few random patches: cheap procedural cracks.
float ccCracks(vec2 p, float seed) {
  vec2 q = p * 0.45 + seed * 17.0;
  float n = sin(q.x * 2.7 + sin(q.y * 1.9) * 2.2) * 0.6
          + sin(q.y * 3.9 + sin(q.x * 1.1 + seed * 5.0) * 1.8) * 0.4;
  float line = 1.0 - smoothstep(0.0, 0.05, abs(n));
  float patchMask = step(0.45, ccHash(floor(q * 0.35) + seed));
  return line * patchMask;
}
`;

const FRAGMENT_BODY = /* glsl */ `
#include <emissivemap_fragment>
{
  bool facesX = abs(vFacadeNormal.x) > 0.5;
  bool isRoof = abs(vFacadeNormal.y) > 0.5;
  float along = facesX ? vFacadePos.z : vFacadePos.x;
  vec2 facade = isRoof ? vFacadePos.xz : vec2(along, vFacadePos.y);
  vec3 language = diffuseColor.rgb;

  // Distance (world units) to the nearest edge of this face: drives the
  // wireframe and neon styles and the roof parapet.
  float halfWidth = 0.5 * (facesX ? vRoofSize.y : vRoofSize.x);
  vec2 inset = vRoofSize * 0.5 - abs(vFacadePos.xz);
  float edgeDistance = isRoof
    ? min(inset.x, inset.y)
    : min(halfWidth - abs(along), min(vFacadePos.y, abs(vHeight - vFacadePos.y)));
  if (!isRoof && vLedge > 0.0) edgeDistance = min(edgeDistance, abs(vFacadePos.y - vLedge));
  float edgePx = max(fwidth(edgeDistance), 1e-4);
  float edgeLine = 1.0 - smoothstep(edgePx * 0.75, edgePx * 1.75, edgeDistance);

  if (uPalette > 3.5) {
    // Wireframe: only the edges of each block remain, lit in its language color.
    if (edgeLine < 0.05) discard;
    diffuseColor.rgb = vec3(0.0);
    totalEmissiveRadiance += mix(vec3(0.35, 0.85, 1.0), language, 0.55) * 1.6 * edgeLine;
  } else {
  // Soft contact shadow: the first few units of every facade are darker.
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 5.0, vFacadePos.y));

  if (uPalette > 0.5 && uPalette < 1.5) {
    // Minimal: an architect's clay model with a hint of the language color.
    diffuseColor.rgb = mix(vec3(0.83, 0.81, 0.77), language, 0.16);
  } else if (uPalette > 1.5 && uPalette < 2.5) {
    // Neon: dark glass towers outlined in their language color.
    diffuseColor.rgb = mix(vec3(0.03, 0.03, 0.06), language, 0.08);
    float glowEdge = 1.0 - smoothstep(0.0, max(edgePx * 3.0, 0.09), edgeDistance);
    totalEmissiveRadiance += language * (0.9 + 1.4 * uNight) * glowEdge;
  } else if (uPalette > 2.5) {
    // Realistic: concrete and glass, the language only tints the stone.
    diffuseColor.rgb = mix(vec3(0.58, 0.58, 0.56), language, 0.22);
  }

  // An inset parapet makes overlapping towers readable from above. It is
  // purely a surface detail: height and footprint still encode the data.
  if (isRoof && vFacadeNormal.y > 0.5) {
    float border = clamp(min(vRoofSize.x, vRoofSize.y) * 0.07, 0.07, 0.55);
    float rim = (1.0 - smoothstep(border - edgePx, border + edgePx, edgeDistance))
              * (1.0 - smoothstep(border, border * 3.0, edgePx));
    diffuseColor.rgb *= mix(0.91, 1.22, rim);
  }

  // Abandoned buildings: dusty and desaturated, with cracks and moss at street level.
  if (vDecay > 0.0) {
    float gray = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gray) * vec3(0.92, 0.85, 0.74), 0.5 * vDecay);
    vec2 crackScale = fwidth(facade);
    float crackDetail = 1.0 - smoothstep(0.4, 1.2, max(crackScale.x, crackScale.y));
    diffuseColor.rgb *= 1.0 - 0.8 * ccCracks(facade, vSeed) * vDecay * crackDetail;
    if (!isRoof) {
      float moss = (1.0 - smoothstep(0.0, 2.6, vFacadePos.y))
        * step(0.35, ccHash(floor(facade * 1.6) + vSeed * 9.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.28, 0.14), 0.55 * moss * vDecay);
    }
  }

  // A recessed spandrel below a setback separates the crown from its shaft.
  // Antialias in world space; distant crowns do not acquire a one-pixel dark halo.
  if (!isRoof && vLedge > 0.0) {
    float band = clamp(vHeight * 0.025, 0.22, 1.4);
    float below = vLedge - vFacadePos.y;
    float aa = max(fwidth(below), 0.02);
    float seam = smoothstep(-aa, aa, below) * (1.0 - smoothstep(band-aa, band+aa, below));
    diffuseColor.rgb *= 1.0 - 0.27 * seam * (1.0 - smoothstep(band, 2.0 * band, aa));
  }

  if (vGlow >= 0.0 && !isRoof) {
    vec2 cell = vec2(along / 1.05, (vFacadePos.y - 0.4) / 1.4);
    vec2 id = floor(cell);
    vec2 f = fract(cell);
    float frame = step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.8) * step(0.0, cell.y);
    float face = facesX ? sign(vFacadeNormal.x) : 2.0 * sign(vFacadeNormal.z);
    float lit = step(ccHash(id + vec2(vSeed * 17.0 + face * 3.1, vSeed * 5.3)), vGlow) * frame;

    // Level of detail: once window cells shrink to a pixel or two, blend to their average
    // brightness instead of shimmering.
    vec2 footprint = fwidth(cell);
    float lod = smoothstep(0.3, 0.9, max(footprint.x, footprint.y));
    float windows = mix(lit, vGlow * 0.36, lod);

    vec3 lamp = mix(vec3(1.0, 0.66, 0.3), vec3(1.0, 0.84, 0.52), ccHash(id + vSeed));
    if (uPalette > 1.5 && uPalette < 2.5) {
      lamp = mix(vec3(0.2, 0.95, 1.0), vec3(1.0, 0.25, 0.85), ccHash(id + vSeed * 3.0));
    }
    totalEmissiveRadiance += lamp * windows * uWindowIntensity;
    float unlit = frame * (1.0 - lit) * (1.0 - lod);
    diffuseColor.rgb *= 1.0 - (0.35 + 0.3 * vDecay) * unlit;
    if (uPalette > 2.5) {
      // Glass panes: smooth and slightly metallic, they catch the sky by day.
      roughnessFactor = mix(roughnessFactor, 0.18, frame * (1.0 - lod));
      metalnessFactor = mix(metalnessFactor, 0.55, frame * (1.0 - lod) * (1.0 - uNight));
    }
  }

  // Bug-fix hotspots burn: the top floors glow and flicker.
  if (vFire > 0.0) {
    float band = isRoof ? 1.0 : smoothstep(vHeight - 4.0, vHeight, vFacadePos.y);
    float flicker = 0.7 + 0.3 * sin(uTime * 9.0 + vSeed * 40.0) * sin(uTime * 5.3 + vSeed * 13.0);
    totalEmissiveRadiance += vec3(1.0, 0.36, 0.07) * vFire * band * flicker * 1.5;
  }
  }
}
`;

/**
 * Building material: standard PBR shading plus procedural silhouettes,
 * windows, decay, fire and visual styles. Each instance carries `aGlow`
 * (share of lit windows, negative for no windows), `aSeed` (pattern
 * variation), `aDecay` (0–1, abandoned look) and `aFire` (0–1, burning top
 * floors).
 */
export function createBuildingMaterial(): {
  material: MeshStandardMaterial;
  depthMaterial: MeshDepthMaterial;
  uniforms: BuildingUniforms;
} {
  const uniforms: BuildingUniforms = {
    uWindowIntensity: { value: 1.05 },
    uTime: { value: 0 },
    uPalette: { value: 0 },
    uNight: { value: 0 },
  };
  const material = new MeshStandardMaterial({ roughness: 0.72, metalness: 0.08 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace('#include <emissivemap_fragment>', FRAGMENT_BODY);
  };
  material.customProgramCacheKey = () => 'codecity-building-v5';

  // Shadows must use the same silhouettes as the visible towers.
  const depthMaterial = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  depthMaterial.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float aGlow;\nattribute float aSeed;\nattribute float aTier;',
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${SHAPE}`);
  };
  depthMaterial.customProgramCacheKey = () => 'codecity-building-depth-v1';
  return { material, depthMaterial, uniforms };
}
