import { MeshStandardMaterial } from 'three';

/** Uniforms shared with the injected building shader. */
export interface BuildingUniforms {
  readonly uWindowIntensity: { value: number };
  /** Seconds, drives fire flicker. Frozen when the user prefers reduced motion. */
  readonly uTime: { value: number };
}

const VERTEX_DECLARATIONS = /* glsl */ `
attribute float aGlow;
attribute float aSeed;
attribute float aDecay;
attribute float aFire;
varying vec3 vFacadePos;
varying vec3 vFacadeNormal;
varying float vGlow;
varying float vSeed;
varying float vDecay;
varying float vFire;
varying float vHeight;
varying vec2 vRoofSize;
`;

const VERTEX_BODY = /* glsl */ `
#ifdef USE_INSTANCING
  vec3 ccScale = vec3(
    length(instanceMatrix[0].xyz),
    length(instanceMatrix[1].xyz),
    length(instanceMatrix[2].xyz)
  );
#else
  vec3 ccScale = vec3(1.0);
#endif
vFacadePos = position * ccScale;
vFacadeNormal = normal;
vGlow = aGlow;
vSeed = aSeed;
vDecay = aDecay;
vFire = aFire;
vHeight = ccScale.y;
vRoofSize = ccScale.xz;
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform float uWindowIntensity;
uniform float uTime;
varying vec3 vFacadePos;
varying vec3 vFacadeNormal;
varying float vGlow;
varying float vSeed;
varying float vDecay;
varying float vFire;
varying float vHeight;
varying vec2 vRoofSize;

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

  // Soft contact shadow: the first few units of every facade are darker.
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 5.0, vFacadePos.y));

  // An inset parapet makes overlapping towers readable from above. It is
  // purely a surface detail: height and footprint still encode the data.
  if (isRoof && vFacadeNormal.y > 0.5) {
    vec2 inset = vRoofSize * 0.5 - abs(vFacadePos.xz);
    float border = clamp(min(vRoofSize.x, vRoofSize.y) * 0.07, 0.07, 0.55);
    float edge = min(inset.x, inset.y);
    float px = max(fwidth(edge), 0.01);
    float rim = (1.0 - smoothstep(border - px, border + px, edge))
              * (1.0 - smoothstep(border, border * 3.0, px));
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
    totalEmissiveRadiance += lamp * windows * uWindowIntensity;
    diffuseColor.rgb *= 1.0 - (0.35 + 0.3 * vDecay) * frame * (1.0 - lit) * (1.0 - lod);
  }

  // Bug-fix hotspots burn: the top floors glow and flicker.
  if (vFire > 0.0) {
    float band = isRoof ? 1.0 : smoothstep(vHeight - 4.0, vHeight, vFacadePos.y);
    float flicker = 0.7 + 0.3 * sin(uTime * 9.0 + vSeed * 40.0) * sin(uTime * 5.3 + vSeed * 13.0);
    totalEmissiveRadiance += vec3(1.0, 0.36, 0.07) * vFire * band * flicker * 1.5;
  }
}
`;

/**
 * Building material: standard PBR shading plus procedural windows, decay and
 * fire. Each instance carries `aGlow` (share of lit windows, negative for no
 * windows), `aSeed` (pattern variation), `aDecay` (0–1, abandoned look) and
 * `aFire` (0–1, burning top floors).
 */
export function createBuildingMaterial(): {
  material: MeshStandardMaterial;
  uniforms: BuildingUniforms;
} {
  const uniforms: BuildingUniforms = { uWindowIntensity: { value: 1.05 }, uTime: { value: 0 } };
  const material = new MeshStandardMaterial({ roughness: 0.72, metalness: 0.08 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindowIntensity = uniforms.uWindowIntensity;
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace('#include <emissivemap_fragment>', FRAGMENT_BODY);
  };
  material.customProgramCacheKey = () => 'codecity-building-v3';
  return { material, uniforms };
}
