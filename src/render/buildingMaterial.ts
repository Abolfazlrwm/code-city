import { MeshStandardMaterial } from 'three';

/** Uniforms shared with the injected window shader. */
export interface WindowUniforms {
  readonly uWindowIntensity: { value: number };
}

const VERTEX_DECLARATIONS = /* glsl */ `
attribute float aGlow;
attribute float aSeed;
varying vec3 vFacadePos;
varying vec3 vFacadeNormal;
varying float vGlow;
varying float vSeed;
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
`;

const FRAGMENT_DECLARATIONS = /* glsl */ `
uniform float uWindowIntensity;
varying vec3 vFacadePos;
varying vec3 vFacadeNormal;
varying float vGlow;
varying float vSeed;

// Hash without sine (Dave Hoskins), stable on mobile GPUs.
float ccHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

const FRAGMENT_BODY = /* glsl */ `
#include <emissivemap_fragment>
{
  // Soft contact shadow: the first few units of every facade are darker.
  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.0, 5.0, vFacadePos.y));

  if (vGlow >= 0.0 && abs(vFacadeNormal.y) < 0.5) {
    bool facesX = abs(vFacadeNormal.x) > 0.5;
    float along = facesX ? vFacadePos.z : vFacadePos.x;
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
    diffuseColor.rgb *= 1.0 - 0.35 * frame * (1.0 - lit) * (1.0 - lod);
  }
}
`;

/**
 * Building material: standard PBR shading plus procedural windows. Each
 * instance carries `aGlow` (share of lit windows, negative for no windows) and
 * `aSeed` (pattern variation).
 */
export function createBuildingMaterial(): {
  material: MeshStandardMaterial;
  uniforms: WindowUniforms;
} {
  const uniforms: WindowUniforms = { uWindowIntensity: { value: 1.05 } };
  const material = new MeshStandardMaterial({ roughness: 0.72, metalness: 0.08 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindowIntensity = uniforms.uWindowIntensity;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERTEX_DECLARATIONS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAGMENT_DECLARATIONS}`)
      .replace('#include <emissivemap_fragment>', FRAGMENT_BODY);
  };
  material.customProgramCacheKey = () => 'codecity-building-windows-v1';
  return { material, uniforms };
}
