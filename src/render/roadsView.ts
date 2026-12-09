import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Vector3,
} from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import { createRandom } from '../util/random.ts';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { RoutingInput } from '../layout/roads.ts';
import {
  districtSkylines,
  roadControlPoints,
  sampleBSpline,
  selectRoadEdges,
  visibleRoadCount,
} from '../layout/roads.ts';

/** Importer end of a road (where the traffic comes from). */
const FROM_COLOR = new Color(0.35, 0.85, 1.0);
/** Imported end (where the traffic goes). */
const TO_COLOR = new Color(1.0, 0.68, 0.28);
const SEGMENTS = 14;
export const MAX_ROAD_EDGES = 12_000;
/** Width of the selected building's roads, in CSS pixels. */
const FOCUS_WIDTH_PX = 3;
/** Width of a highlighted route (a cycle, a dependency chain), in CSS pixels. */
const ROUTE_WIDTH_PX = 4;

const scratch = new Color();

/**
 * Per-road opacity: additive blending sums overlapping roads, so busy cities
 * get fainter individual roads and bundles still read as brighter "traffic"
 * without saturating to white.
 */
function roadOpacity(edgeCount: number): number {
  return Math.min(0.5, Math.max(0.07, 0.75 / Math.sqrt(Math.max(1, edgeCount) / 30)));
}

/**
 * Line-segment pairs (positions and gradient colors) for a set of roads,
 * plus a flow attribute per vertex: how far along its road it lies (0 at
 * the importer, 1 at the imported file) and a per-road phase for traffic.
 */
function roadSegments(
  input: RoutingInput,
  edges: readonly (readonly [number, number])[],
): { positions: Float32Array; colors: Float32Array; flows: Float32Array } {
  const skylines = districtSkylines(input.layout, input.heightOf);
  const positions = new Float32Array(edges.length * SEGMENTS * 6);
  const colors = new Float32Array(edges.length * SEGMENTS * 6);
  const flows = new Float32Array(edges.length * SEGMENTS * 4);
  let offset = 0;
  let flow = 0;
  for (const [from, to] of edges) {
    const samples = sampleBSpline(roadControlPoints(input, skylines, from, to), SEGMENTS);
    // A stable pseudo-random phase per road keeps pulses from marching in step.
    const phase = ((from * 7919 + to * 104729) % 997) / 997;
    for (let s = 0; s < samples.length - 1; s++) {
      const a = samples[s];
      const b = samples[s + 1];
      if (!a || !b) {
        continue;
      }
      positions.set([a.x, a.y, a.z, b.x, b.y, b.z], offset);
      scratch.copy(FROM_COLOR).lerp(TO_COLOR, s / SEGMENTS);
      colors.set([scratch.r, scratch.g, scratch.b], offset);
      scratch.copy(FROM_COLOR).lerp(TO_COLOR, (s + 1) / SEGMENTS);
      colors.set([scratch.r, scratch.g, scratch.b], offset + 3);
      flows.set([s / SEGMENTS, phase, (s + 1) / SEGMENTS, phase], flow);
      offset += 6;
      flow += 4;
    }
  }
  return {
    positions: positions.subarray(0, offset),
    colors: colors.subarray(0, offset),
    flows: flows.subarray(0, flow),
  };
}

/**
 * Traffic: pulses of light running along every road from the importing file
 * to the imported one. Patched into the stock line material, so the roads
 * stay one draw call.
 */
function addTraffic(material: LineBasicMaterial, uniforms: TrafficUniforms): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTrafficTime = uniforms.time;
    shader.uniforms.uTraffic = uniforms.on;
    shader.vertexShader = `attribute vec2 aFlow;\nvarying vec2 vFlow;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n  vFlow = aFlow;',
    )}`;
    shader.fragmentShader = `uniform float uTrafficTime;\nuniform float uTraffic;\nvarying vec2 vFlow;\n${shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
  float wave = fract(vFlow.x * 3.0 - uTrafficTime * 0.42 + vFlow.y);
  float pulse = smoothstep(0.0, 0.06, wave) * (1.0 - smoothstep(0.06, 0.26, wave));
  diffuseColor.rgb *= mix(1.0, 0.5 + 2.8 * pulse, uTraffic);`,
    )}`;
  };
  material.customProgramCacheKey = () => 'code-city-traffic';
}

interface TrafficUniforms {
  readonly time: { value: number };
  readonly on: { value: number };
}

/** Dashes on highlighted routes, in world units, and how fast they flow. */
const ROUTE_DASH = { dash: 1.6, gap: 2.4, speed: 5 } as const;

/**
 * Dependency roads: every import becomes a bundled light trail from the
 * importing building (cyan end) to the imported one (amber end), all in one
 * draw call. Additive blending makes busy bundles glow brighter, like
 * traffic. The selected building's own roads are drawn again on top as
 * thick, opaque lines.
 */
export class RoadsView {
  readonly group = new Group();
  private all: LineSegments<BufferGeometry, LineBasicMaterial> | null = null;
  private focus: LineSegments2 | null = null;
  private route: LineSegments2 | null = null;
  private focusActive = false;
  private routeActive = false;
  private readonly traffic: TrafficUniforms = { time: { value: 0 }, on: { value: 0 } };
  /** Traffic pulses move (false: roads are drawn still, e.g. for reduced motion). */
  private trafficEnabled = false;
  private frameSkip = false;
  private graph: DependencyGraph | null = null;
  private drawnEdges = 0;
  private readonly resolution = { width: 1, height: 1 };

  constructor() {
    this.group.name = 'roads';
  }

  get edgeCount(): number {
    return this.drawnEdges;
  }

  /** Canvas size in pixels; needed for pixel-wide focus lines. */
  setResolution(width: number, height: number): void {
    this.resolution.width = width;
    this.resolution.height = height;
    this.focus?.material.resolution.set(width, height);
    this.route?.material.resolution.set(width, height);
  }

  /** (Re)build all roads, e.g. when the graph or building heights change. */
  build(layout: CityLayout, heightOf: (id: number) => number, graph: DependencyGraph): void {
    this.disposeAll();
    this.graph = graph;
    const edges = selectRoadEdges(graph.edges, MAX_ROAD_EDGES);
    this.drawnEdges = edges.length;
    if (edges.length === 0) {
      return;
    }
    // A fixed shuffle makes each prefix representative of the whole network.
    // Zooming changes how many complete roads are drawn, never their identity.
    const random = createRandom(7301);
    for (let i = edges.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      const a = edges[i];
      const b = edges[j];
      if (a && b) {
        edges[i] = b;
        edges[j] = a;
      }
    }
    const { positions, colors, flows } = roadSegments({ layout, heightOf }, edges);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aFlow', new Float32BufferAttribute(flows, 2));
    geometry.computeBoundingSphere();
    const material = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: roadOpacity(edges.length),
      blending: AdditiveBlending,
      depthWrite: false,
    });
    addTraffic(material, this.traffic);
    this.all = new LineSegments(geometry, material);
    const origin = new Vector3();
    const total = edges.length;
    const extent = layout.size;
    this.all.onBeforeRender = (_renderer, _scene, camera) => {
      origin.setFromMatrixPosition(this.group.matrixWorld);
      const n = visibleRoadCount(
        total,
        extent,
        origin.distanceTo(camera.position),
        this.resolution.height,
      );
      geometry.setDrawRange(0, n * SEGMENTS * 2);
    };
    this.all.renderOrder = 2;
    this.all.frustumCulled = false;
    this.group.add(this.all);
  }

  /** Highlight the roads of one building (null clears the highlight). */
  setFocus(buildingId: number | null, layout: CityLayout, heightOf: (id: number) => number): void {
    this.disposeFocus();
    const graph = this.graph;
    this.focusActive = buildingId !== null;
    this.dimBackground();
    if (buildingId === null || !graph) {
      return;
    }
    const outgoing = (graph.outgoing.get(buildingId) ?? []).map((to) => [buildingId, to] as const);
    const incoming = (graph.incoming.get(buildingId) ?? []).map(
      (from) => [from, buildingId] as const,
    );
    this.focus = this.thickLines([...outgoing, ...incoming], layout, heightOf, FOCUS_WIDTH_PX);
  }

  /**
   * Draw a route on top of everything: the links of an import cycle or a
   * dependency chain, as [importer, imported] building pairs (null clears it).
   */
  setRoute(
    edges: readonly (readonly [number, number])[] | null,
    layout: CityLayout,
    heightOf: (id: number) => number,
  ): void {
    this.disposeRoute();
    this.routeActive = edges !== null && edges.length > 0;
    this.dimBackground();
    if (edges && edges.length > 0) {
      this.route = this.thickLines(edges, layout, heightOf, ROUTE_WIDTH_PX);
      if (this.route) {
        this.route.computeLineDistances();
        this.route.material.dashSize = ROUTE_DASH.dash;
        this.route.material.gapSize = ROUTE_DASH.gap;
        this.route.material.dashed = this.trafficEnabled;
      }
    }
  }

  private dimBackground(): void {
    if (!this.all) return;
    const dim = this.routeActive ? 0.2 : this.focusActive ? 0.3 : 1;
    this.all.material.opacity = roadOpacity(this.drawnEdges) * dim;
  }

  private thickLines(
    edges: readonly (readonly [number, number])[],
    layout: CityLayout,
    heightOf: (id: number) => number,
    width: number,
  ): LineSegments2 | null {
    if (edges.length === 0) {
      return null;
    }
    const { positions, colors } = roadSegments({ layout, heightOf }, edges);
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(positions);
    geometry.setColors(colors);
    const material = new LineMaterial({
      linewidth: width,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
      depthWrite: false,
    });
    material.resolution.set(this.resolution.width, this.resolution.height);
    const lines = new LineSegments2(geometry, material);
    lines.renderOrder = 10;
    lines.frustumCulled = false;
    this.group.add(lines);
    return lines;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /** Let traffic pulses (and route dashes) flow, or hold everything still. */
  setTraffic(enabled: boolean): void {
    this.trafficEnabled = enabled;
    this.traffic.on.value = enabled ? 1 : 0;
    if (this.route) this.route.material.dashed = enabled;
  }

  /**
   * Advance traffic by `delta` seconds; returns whether a frame should be
   * drawn. Runs at half the display rate: smooth enough for light pulses,
   * half the GPU work.
   */
  tickTraffic(delta: number): boolean {
    if (!this.trafficEnabled || !this.group.visible || this.drawnEdges === 0) return false;
    this.traffic.time.value += delta;
    if (this.route) this.route.material.dashOffset -= ROUTE_DASH.speed * delta;
    this.frameSkip = !this.frameSkip;
    return !this.frameSkip;
  }

  dispose(): void {
    this.disposeAll();
    this.group.removeFromParent();
  }

  private disposeAll(): void {
    this.disposeFocus();
    this.disposeRoute();
    if (this.all) {
      this.all.geometry.dispose();
      this.all.material.dispose();
      this.all.removeFromParent();
      this.all = null;
    }
    this.drawnEdges = 0;
  }

  private disposeFocus(): void {
    if (this.focus) {
      this.focus.geometry.dispose();
      this.focus.material.dispose();
      this.focus.removeFromParent();
      this.focus = null;
    }
  }

  private disposeRoute(): void {
    if (this.route) {
      this.route.geometry.dispose();
      this.route.material.dispose();
      this.route.removeFromParent();
      this.route = null;
    }
  }
}
