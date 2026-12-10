import { Mesh, MeshStandardMaterial, PlaneGeometry, Ray, Raycaster, Vector2, Vector3 } from 'three';
import type { InstancedMesh } from 'three';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { Weather } from '../model/ci.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import type { HeightScale } from '../model/metrics.ts';
import { joinList, t } from '../i18n/i18n.ts';
import { CameraRig } from '../render/cameraRig.ts';
import type { PickTarget } from '../render/cityView.ts';
import type { Insets } from '../render/insets.ts';
import { createPlaceholderSkyline } from '../render/placeholder.ts';
import { landmarkDistricts, placeLabels } from '../render/districtLabels.ts';
import type { ScreenBox } from '../render/districtLabels.ts';
import type { Look } from '../render/look.ts';
import { DEFAULT_LOOK, QUALITY, resolveQuality } from '../render/look.ts';
import { onMotionChange, reducedMotion } from '../render/motion.ts';
import { Atmosphere } from '../render/atmosphere.ts';
import type { Light } from '../render/sky.ts';
import { Stage } from '../render/stage.ts';
import { WeatherSystem } from '../render/weather.ts';
import type { InfoRow } from '../ui/buildingInfo.ts';
import { buildingRows, districtRows } from '../ui/buildingInfo.ts';
import { h } from '../ui/dom.ts';
import { Tooltip } from '../ui/tooltip.ts';
import { CityInstance } from './cityInstance.ts';

const CLICK_SLOP_PX = 6;

function deviceHints(): { coarsePointer: boolean; devicePixelRatio: number; shortSide: number } {
  return {
    coarsePointer: window.matchMedia('(pointer: coarse)').matches,
    devicePixelRatio: window.devicePixelRatio,
    shortSide: Math.min(window.screen.width, window.screen.height),
  };
}
const CLICK_MAX_MS = 500;
/** Framing radius for the demo skyline that matches the start-up view. */
const PLACEHOLDER_RADIUS = 145;

export interface CityPlacement {
  readonly model: CityModel;
  readonly layout: CityLayout;
  /** Shown above the city in compare mode. */
  readonly label?: string;
}

interface Hit {
  readonly instance: CityInstance;
  readonly target: PickTarget;
  readonly distance: number;
}

function rowsTable(rows: readonly InfoRow[]): HTMLElement {
  return h(
    'dl',
    { class: 'info-rows' },
    ...rows.flatMap((row) => [
      h('dt', { text: row.label }),
      h('dd', { class: 'bidi', text: row.value, attrs: { dir: 'auto' } }),
    ]),
  );
}

/** Another explorer of a shared session, drawn where they are looking. */
export interface PeerMarker {
  readonly id: string;
  readonly name: string;
  /** `#rrggbb` (validated by the session protocol). */
  readonly color: string;
  /** A short second line, such as the file they selected. */
  readonly detail: string | null;
  /** World position of the spot they look at. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface PeerLabel {
  readonly element: HTMLElement;
  readonly name: HTMLElement;
  readonly detail: HTMLElement;
  /** Where the label is drawn; eases towards `goal` so updates glide. */
  readonly anchor: Vector3;
  readonly goal: Vector3;
}

interface DistrictLabel {
  readonly element: HTMLElement;
  /** Center of the district's platform. */
  readonly anchor: Vector3;
  /** Mid-points of two platform edges, to judge the district's size on screen. */
  readonly edges: readonly [Vector3, Vector3];
  /** Measured once, the first time the label is shown. */
  width: number;
  height: number;
}

/**
 * Owns the 3D stage, the shared sky and camera, and the cities standing on
 * it (one normally, two side by side in compare mode). Turns pointer input
 * into hover tooltips and click-to-focus across all cities.
 */
export class CityScene {
  readonly stage: Stage;
  readonly rig: CameraRig;
  /** Called when the selection changes (building null = nothing selected). */
  onSelect: ((instance: CityInstance | null, building: Building | null) => void) | null = null;

  private readonly tooltip = new Tooltip();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private readonly weather: WeatherSystem;
  private readonly labelLayer: HTMLElement;
  private readonly beacon = h('span', { class: 'tour-beacon', attrs: { 'aria-hidden': 'true' } });
  private anchor: Vector3 | null = null;
  private cities: CityInstance[] = [];
  private labels: { element: HTMLElement; anchor: Vector3 }[] = [];
  /** Folder names over the largest districts of a single city, in priority order. */
  private districtLabels: DistrictLabel[] = [];
  private readonly peers = new Map<string, PeerLabel>();
  private river: Mesh<PlaneGeometry, MeshStandardMaterial> | null = null;
  private placeholder: InstancedMesh | null;
  private pointer: { x: number; y: number } | null = null;
  private pointerDirty = false;
  private press: { x: number; y: number; time: number } | null = null;
  private roadsVisible = true;
  private lifeEffects = true;
  private clock = 0;
  private reducedMotion = reducedMotion();
  private look: Look = DEFAULT_LOOK;
  private readonly atmosphere: Atmosphere;
  private ciWeather: Weather = 'clear';
  private showcase = false;
  /** A slow orbit while the guided tour lingers at a stop. */
  private drift = false;

  constructor(container: HTMLElement) {
    this.stage = new Stage(container);
    this.rig = new CameraRig(this.stage);
    this.weather = new WeatherSystem(this.stage);
    this.atmosphere = new Atmosphere(this.stage);
    this.weather.onLight = (light) => {
      this.atmosphere.setLight(light);
      for (const city of this.cities) {
        this.lightCity(city, light);
      }
    };
    this.stage.onFrame((delta) => this.atmosphere.tick(delta, this.reducedMotion));
    // Dependency traffic flows while roads are shown (see RoadsView.tickTraffic).
    this.stage.onFrame((delta) => {
      let moving = false;
      for (const city of this.cities) {
        if (city.tickTraffic(delta)) moving = true;
      }
      return moving;
    });
    this.labelLayer = h('div', { class: 'city-labels', attrs: { 'aria-hidden': 'true' } });
    this.stage.onFrame((delta) => this.glidePeers(delta));
    this.beacon.hidden = true;
    this.labelLayer.appendChild(this.beacon);
    container.appendChild(this.labelLayer);
    document.body.appendChild(this.tooltip.element);
    onMotionChange((reduced) => {
      this.reducedMotion = reduced;
      for (const city of this.cities) city.setTraffic(this.trafficMoves());
      if (this.placeholder || this.showcase || this.drift) {
        this.stage.controls.autoRotate = !reduced;
        this.stage.stopInertia();
      }
      this.stage.requestRender();
    });

    this.placeholder = createPlaceholderSkyline();
    this.stage.scene.add(this.placeholder);
    this.stage.controls.autoRotate = !this.reducedMotion;
    this.stage.controls.autoRotateSpeed = 0.4;

    const canvas = this.stage.renderer.domElement;
    canvas.addEventListener('pointermove', (event) => {
      if (this.showcase) return;
      this.pointer = { x: event.clientX, y: event.clientY };
      this.pointerDirty = true;
    });
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.pointerDirty = true;
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.press = { x: event.clientX, y: event.clientY, time: performance.now() };
    });
    canvas.addEventListener('pointerup', (event) => {
      const press = this.press;
      this.press = null;
      if (this.showcase) return;
      if (
        press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < CLICK_SLOP_PX &&
        performance.now() - press.time < CLICK_MAX_MS
      ) {
        this.click(event.clientX, event.clientY);
      }
    });
    // The building under a resting pointer (and the labels) move with the camera.
    this.stage.controls.addEventListener('change', () => {
      this.pointerDirty = true;
    });
    this.stage.onResize((width, height) => {
      for (const city of this.cities) {
        city.setRoadResolution(width, height);
      }
      this.pointerDirty = true;
    });
    this.stage.onViewChange(() => {
      this.pointerDirty = true;
    });
    this.stage.onFrame((delta) => {
      if (this.pointerDirty) {
        this.pointerDirty = false;
        this.updateHover();
        this.updateLabels();
      }
      // Flames flicker while something burns (frozen for reduced motion).
      const burning = this.cities.some((city) => city.burning);
      if (!burning || this.reducedMotion) {
        return false;
      }
      this.clock += delta;
      for (const city of this.cities) {
        city.animate(this.clock, this.stage.height);
      }
      return true;
    });
  }

  /** Cities currently on the stage (one, or two in compare mode). */
  get instances(): readonly CityInstance[] {
    return this.cities;
  }

  /** The first (or only) city. */
  get primary(): CityInstance | null {
    return this.cities[0] ?? null;
  }

  /** Show one city, replacing whatever stood here before. */
  showCity(model: CityModel, layout: CityLayout, heightScale: HeightScale): CityInstance {
    const [city] = this.showCities([{ model, layout }], heightScale);
    if (!city) {
      throw new Error('showCities returned no city');
    }
    return city;
  }

  /** Show cities side by side (left to right), sharing one height scale. */
  showCities(placements: readonly CityPlacement[], heightScale: HeightScale): CityInstance[] {
    this.clearCity();
    this.removePlaceholder();
    this.stage.controls.autoRotate = false;
    this.stage.stopInertia();

    const sizes = placements.map((placement) => placement.layout.size);
    const widest = Math.max(...sizes, 1);
    const gap = placements.length > 1 ? widest * 0.18 + 24 : 0;
    const total = sizes.reduce((sum, size) => sum + size, 0) + gap * (sizes.length - 1);
    let cursor = -total / 2;
    this.cities = placements.map((placement, index) => {
      const size = sizes[index] ?? 0;
      const city = new CityInstance(
        placement.model,
        placement.layout,
        heightScale,
        cursor + size / 2,
      );
      cursor += size + gap;
      city.setRoadsVisible(this.roadsVisible);
      city.setLifeEffects(this.lifeEffects);
      city.setPalette(this.look.palette);
      city.setStreetsVisible(this.look.streets);
      city.setTraffic(this.trafficMoves());
      city.setRoadResolution(this.stage.width, this.stage.height);
      this.lightCity(city, this.weather.light);
      this.stage.scene.add(city.group);
      return city;
    });

    if (placements.length > 1) {
      this.addRiver(total, widest, gap);
    }
    this.labels = this.cities.map((city, index) => {
      const element = h('div', { class: 'city-label', text: placements[index]?.label ?? '' });
      element.hidden = placements.length < 2;
      this.labelLayer.appendChild(element);
      return { element, anchor: new Vector3(city.offsetX, 0, -city.layout.size / 2) };
    });
    // Twin cities already carry their own names; district names would crowd them.
    const single = this.cities.length === 1 ? this.cities[0] : undefined;
    if (single) this.createDistrictLabels(single);

    const radius = this.radius();
    const skyline = Math.max(...this.cities.map((city) => city.view.radius)) * 0.5;
    this.weather.setCitySize(radius, skyline);
    this.atmosphere.setCitySize(radius, skyline);
    this.rig.frame(new Vector3(0, 0, 0), radius, true, this.roofs());
    this.pointerDirty = true;
    this.stage.warmUp();
    this.stage.requestRender();
    return this.cities;
  }

  /** Back to the demo skyline shown before any repository is loaded. */
  showPlaceholder(): void {
    this.clearCity();
    if (!this.placeholder) {
      this.placeholder = createPlaceholderSkyline();
      this.stage.scene.add(this.placeholder);
    }
    this.weather.setCitySize(PLACEHOLDER_RADIUS, 40);
    this.rig.frame(new Vector3(0, 0, 0), PLACEHOLDER_RADIUS);
    this.stage.controls.autoRotate = !this.reducedMotion;
    this.stage.requestRender();
  }

  clearCity(): void {
    for (const city of this.cities) {
      city.dispose();
    }
    this.cities = [];
    for (const label of this.labels) {
      label.element.remove();
    }
    this.labels = [];
    for (const label of this.districtLabels) {
      label.element.remove();
    }
    this.districtLabels = [];
    this.setPeerMarkers([]);
    if (this.river) {
      this.river.geometry.dispose();
      this.river.material.dispose();
      this.river.removeFromParent();
      this.river = null;
    }
    this.tooltip.hide();
    this.onSelect?.(null, null);
    this.stage.requestRender();
  }

  /**
   * Showcase mode for the start screen: the city slowly turns on its own,
   * shifted aside for the hero text; the visitor cannot grab or pick it.
   */
  setShowcase(on: boolean, shift = 0): void {
    this.showcase = on;
    const controls = this.stage.controls;
    controls.enabled = !on;
    // A backdrop that cannot be steered is not a stop for the Tab key.
    this.stage.renderer.domElement.tabIndex = on ? -1 : 0;
    controls.autoRotate = on && !this.reducedMotion;
    controls.autoRotateSpeed = 0.20;
    this.stage.setViewShift(on ? shift : 0);
    this.pointerDirty = true;
    if (on) {
      this.pointer = null;
      this.tooltip.hide();
      for (const city of this.cities) city.view.setHovered(null);
    }
    this.stage.requestRender();
  }

  /**
   * Panels cover the map's edges by `insets`: the view centres in the free
   * part between them (and framing fits the city there).
   */
  setViewInsets(insets: Insets, animate = true): void {
    this.stage.setViewInsets(insets, animate && !this.reducedMotion);
  }

  /** Jump the automatic day cycle (the start screen opens at dusk). */
  setDayPhase(phase: number): void {
    if (this.look.timeOfDay === 'auto') this.weather.setPhase(phase);
  }

  /** An opaque atlas page covers the stage. Don't draw or pick underneath it. */
  setCovered(covered: boolean): void {
    this.stage.renderer.domElement.inert = covered;
    this.stage.setSuspended(covered);
    if (covered) {
      this.pointer = null;
      this.press = null;
      this.tooltip.hide();
    }
  }

  /** Weather derived from CI; the visitor's look may override it. */
  setWeather(weather: Weather): void {
    this.ciWeather = weather;
    this.weather.setWeather(this.effectiveWeather());
  }

  /** Apply every visual setting that does not need a new city model. */
  setLook(look: Look): void {
    this.look = look;
    const quality = QUALITY[resolveQuality(look.quality, deviceHints())];
    this.stage.setQuality(quality);
    this.weather.setCloudsAllowed(quality.clouds);
    this.atmosphere.setCount(quality.particles);
    this.atmosphere.setEnabled(look.atmosphere);
    this.weather.setTimeOfDay(look.timeOfDay);
    this.weather.setPalette(look.palette);
    this.weather.setWeather(this.effectiveWeather());
    this.rig.setSpeed(look.cameraSpeed);
    this.pointerDirty = true;
    const controls = this.stage.controls;
    controls.rotateSpeed = look.cameraSpeed;
    controls.zoomSpeed = look.cameraSpeed;
    controls.panSpeed = look.cameraSpeed;
    for (const city of this.cities) {
      city.setPalette(look.palette);
      city.setStreetsVisible(look.streets);
      city.setTraffic(this.trafficMoves());
      this.lightCity(city, this.weather.light);
    }
    this.stage.requestRender();
  }

  /** Traffic flows with the look's consent and without a reduced-motion request. */
  private trafficMoves(): boolean {
    return this.look.traffic && !this.reducedMotion;
  }

  get currentLook(): Look {
    return this.look;
  }

  private effectiveWeather(): Weather {
    const mode = this.look.weather;
    return mode === 'ci' ? this.ciWeather : mode === 'rain' ? 'storm' : 'clear';
  }

  private lightCity(city: CityInstance, light: Light): void {
    const mode = this.look.windows;
    const windows =
      mode === 'off' ? 0 : mode === 'on' ? Math.max(light.windows, 1.3) : light.windows;
    city.view.setWindowIntensity(windows);
    city.setNight(light.night);
  }

  /** Weather particles, clouds, lightning and fire on or off. */
  setLifeEffects(enabled: boolean): void {
    this.lifeEffects = enabled;
    this.weather.setEffectsEnabled(enabled);
    for (const city of this.cities) {
      city.setLifeEffects(enabled);
    }
    this.stage.requestRender();
  }

  setRoadsVisible(visible: boolean): void {
    this.roadsVisible = visible;
    for (const city of this.cities) {
      city.setRoadsVisible(visible);
    }
    this.stage.requestRender();
  }

  setHeightScale(scale: HeightScale): void {
    for (const city of this.cities) {
      city.setHeightScale(scale);
    }
    this.stage.requestRender();
  }

  /** Something about a city changed (activity, analysis…): redraw and re-pick. */
  refresh(): void {
    this.pointerDirty = true;
    this.stage.requestRender();
  }

  /** Select a building (or nothing) and fly to it. */
  select(instance: CityInstance | null, building: Building | null): void {
    for (const city of this.cities) {
      city.setSelected(city === instance && building ? building.id : null);
    }
    if (instance && building) {
      const box = instance.view.buildingBox(building.id);
      if (box) {
        const lift = Math.max(0, 6 - (box.maxY - box.minY));
        this.rig.focus({
          ...box,
          minX: box.minX + instance.offsetX,
          maxX: box.maxX + instance.offsetX,
          maxY: box.maxY + lift,
        });
      }
    }
    this.onSelect?.(building ? instance : null, building);
    this.stage.requestRender();
  }

  /** Tour flights suppress the ordinary file panel. All hit boxes are local
   * to their city, so apply its world offset in a twin-city comparison. */
  visitLandmark(
    instance: CityInstance,
    target: 'building' | 'district',
    path: string,
    marker: string,
  ): void {
    this.beacon.textContent = marker;
    const building = target === 'building' ? instance.model.buildingByPath.get(path) : undefined;
    this.pointer = null;
    this.tooltip.hide();
    for (const city of this.cities) {
      city.view.setHovered(null);
      city.setSelected(city === instance && building ? building.id : null);
    }
    if (building) {
      const box = instance.view.buildingBox(building.id);
      if (box) {
        const x = instance.offsetX + (box.minX + box.maxX) / 2;
        const z = (box.minZ + box.maxZ) / 2;
        const h = box.maxY - box.minY;
        this.anchor = new Vector3(x, box.maxY + 0.15, z);
        const points = [0.3, 0.7, 0.95].map((f) => new Vector3(x, box.minY + h * f, z));
        const aim = new Vector3(x, box.minY + h * 0.6, z);
        const size = Math.max(h, box.maxX - box.minX, box.maxZ - box.minZ);
        const distance = Math.max(30, Math.min(instance.layout.size * 0.17, 90), size * 3.25);
        const camera = this.stage.camera.position;
        const yaw = Math.atan2(camera.x - aim.x, camera.z - aim.z);
        let best = -1;
        let eye = aim.clone().add(new Vector3(0, distance, 0));
        // Test the lower facade, upper facade and roof against the actual
        // spatial index. Change azimuth first; climb above the block if needed.
        search: for (const pitch of [0.58, 0.85, 1.15, 1.4, Math.PI / 2]) {
          for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
            const angle = yaw + (turn * Math.PI) / 4;
            const candidate = aim
              .clone()
              .addScaledVector(
                new Vector3(
                  Math.sin(angle) * Math.cos(pitch),
                  Math.sin(pitch),
                  Math.cos(angle) * Math.cos(pitch),
                ),
                distance,
              );
            let visible = 0;
            for (const p of points) {
              const hit = this.nearestHit(new Ray(candidate, p.clone().sub(candidate).normalize()));
              if (
                hit?.instance === instance &&
                hit.target.kind === 'building' &&
                hit.target.building.id === building.id
              )
                visible++;
            }
            if (visible > best) {
              best = visible;
              eye = candidate;
            }
            if (visible === points.length) break search;
          }
        }
        this.rig.visit(eye, aim, instance.layout.size);
      }
    } else {
      const index = instance.layout.districts.findIndex((d) => d.path === path);
      const d = instance.layout.districts[index];
      if (d) {
        instance.view.markDistrict(index);
        this.anchor = new Vector3(instance.offsetX + d.x + d.w / 2, d.topY, d.z + d.d / 2);
        this.rig.focus({
          minX: d.x + instance.offsetX,
          maxX: d.x + d.w + instance.offsetX,
          minY: d.baseY,
          maxY: d.topY + Math.min(d.w, d.d) * 0.26,
          minZ: d.z,
          maxZ: d.z + d.d,
        });
      }
    }
    this.stage.requestRender();
  }

  /**
   * Architecture views on a city: a colour lens, a spotlight on some buildings
   * and a highlighted route along the roads. Each argument may be null to clear it.
   */
  setLens(instance: CityInstance, colors: Float32Array | null): void {
    instance.setLens(colors);
    this.stage.requestRender();
  }

  setSpotlight(instance: CityInstance, ids: Iterable<number> | null): void {
    instance.setSpotlight(ids);
    this.stage.requestRender();
  }

  setRoute(instance: CityInstance, edges: readonly (readonly [number, number])[] | null): void {
    instance.setRoute(edges);
    this.stage.requestRender();
  }

  /** Fly to show a group of buildings at once (no selection). */
  frameBuildings(instance: CityInstance, ids: Iterable<number>): void {
    const box = instance.view.boxOf(ids);
    if (!box) return;
    this.rig.focus({
      ...box,
      minX: box.minX + instance.offsetX,
      maxX: box.maxX + instance.offsetX,
    });
    this.stage.requestRender();
  }

  /** Outline a district and fly over it (any building selection is cleared). */
  focusDistrict(instance: CityInstance, path: string): void {
    this.select(null, null);
    const index = instance.layout.districts.findIndex((district) => district.path === path);
    const district = instance.layout.districts[index];
    if (!district) return;
    instance.view.markDistrict(index);
    this.rig.focus({
      minX: district.x + instance.offsetX,
      maxX: district.x + district.w + instance.offsetX,
      minY: district.baseY,
      maxY: district.topY + Math.min(district.w, district.d) * 0.26,
      minZ: district.z,
      maxZ: district.z + district.d,
    });
    this.stage.requestRender();
  }

  /** Tour stop for a whole city: no marker, the full skyline in view. */
  overviewCity(instance: CityInstance): void {
    this.clearTourMarker();
    for (const city of this.cities) city.setSelected(null);
    this.rig.frame(
      new Vector3(instance.offsetX, 0, 0),
      instance.view.radius,
      true,
      this.roofs(instance),
    );
    this.stage.requestRender();
  }

  /** Orbit slowly around the current target while a tour plays (never with reduced motion). */
  setTourDrift(on: boolean): void {
    if (this.showcase || this.drift === on) return;
    this.drift = on;
    const controls = this.stage.controls;
    controls.autoRotate = on && !this.reducedMotion;
    controls.autoRotateSpeed = 0.3;
    if (!on) this.stage.stopInertia();
    this.stage.requestRender();
  }

  clearTourMarker(): void {
    this.beacon.hidden = true;
    this.anchor = null;
    this.refresh();
  }

  /** Other explorers of a shared session (an empty list removes them all). */
  setPeerMarkers(markers: readonly PeerMarker[]): void {
    const current = new Set<string>();
    for (const marker of markers) {
      current.add(marker.id);
      let label = this.peers.get(marker.id);
      if (!label) {
        const name = h('span', { class: 'peer-name' });
        const detail = h('span', { class: 'peer-detail' });
        const element = h(
          'div',
          { class: 'peer-marker' },
          h('span', { class: 'peer-dot' }),
          h('span', { class: 'peer-text' }, name, detail),
        );
        this.labelLayer.appendChild(element);
        const at = new Vector3(marker.x, marker.y, marker.z);
        label = { element, name, detail, anchor: at, goal: at.clone() };
        this.peers.set(marker.id, label);
      }
      label.element.style.setProperty('--peer', marker.color);
      label.name.textContent = marker.name;
      label.detail.textContent = marker.detail ?? '';
      label.detail.hidden = marker.detail === null;
      label.goal.set(marker.x, marker.y, marker.z);
    }
    for (const [id, label] of this.peers) {
      if (current.has(id)) continue;
      label.element.remove();
      this.peers.delete(id);
    }
    this.pointerDirty = true;
    this.stage.requestRender();
  }

  /** Markers glide to where their explorer now looks (they jump with reduced motion). */
  private glidePeers(delta: number): boolean {
    let moving = false;
    const ease = this.reducedMotion ? 1 : 1 - Math.exp(-delta * 7);
    for (const label of this.peers.values()) {
      if (label.anchor.distanceToSquared(label.goal) < 1e-4) continue;
      label.anchor.lerp(label.goal, ease);
      moving = true;
    }
    if (moving) this.pointerDirty = true;
    return moving;
  }

  /** Fly back to the overview of all cities. */
  resetCamera(): void {
    if (this.cities.length > 0) {
      this.rig.frame(new Vector3(0, 0, 0), this.radius(), true, this.roofs());
    }
  }

  /** The tallest roof of each city (or of one), kept in the picture when framing. */
  private roofs(only?: CityInstance): Vector3[] {
    const roofs: Vector3[] = [];
    for (const city of only ? [only] : this.cities) {
      const top = city.view.tallestTop();
      if (top) roofs.push(new Vector3(top.x + city.offsetX, top.y, top.z));
    }
    return roofs;
  }

  private radius(): number {
    let radius = 0;
    for (const city of this.cities) {
      radius = Math.max(radius, Math.abs(city.offsetX) + city.view.radius);
    }
    return Math.max(radius, 10);
  }

  private removePlaceholder(): void {
    if (this.placeholder) {
      this.placeholder.removeFromParent();
      this.placeholder.geometry.dispose();
      const material = this.placeholder.material;
      for (const item of Array.isArray(material) ? material : [material]) item.dispose();
      this.placeholder.dispose();
      this.placeholder = null;
    }
  }

  private addRiver(total: number, depth: number, gap: number): void {
    const first = this.cities[0];
    if (!first) {
      return;
    }
    const x = first.offsetX + first.layout.size / 2 + gap / 2;
    this.river = new Mesh(
      new PlaneGeometry(gap * 0.55, Math.max(depth, total * 0.3) * 1.3),
      new MeshStandardMaterial({
        color: 0x1d4f7a,
        emissive: 0x0b2a44,
        roughness: 0.25,
        metalness: 0.2,
      }),
    );
    this.river.rotation.x = -Math.PI / 2;
    this.river.position.set(x, 0.02, 0);
    this.stage.scene.add(this.river);
  }

  private updateLabels(): void {
    if (this.anchor) {
      const p = this.anchor.clone().project(this.stage.camera);
      this.beacon.hidden = p.z < -1 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
      this.beacon.style.left = `${((p.x + 1) * this.stage.width) / 2}px`;
      this.beacon.style.top = `${((1 - p.y) * this.stage.height) / 2}px`;
    }
    this.updateDistrictLabels();
    this.updatePeerLabels();
    if (this.labels.length < 2) {
      return;
    }
    const projected = new Vector3();
    for (const label of this.labels) {
      projected.copy(label.anchor).project(this.stage.camera);
      const visible = projected.z < 1;
      label.element.style.transform = `translate(-50%, -100%) translate(${
        ((projected.x + 1) / 2) * this.stage.width
      }px, ${((1 - projected.y) / 2) * this.stage.height}px)`;
      label.element.style.opacity = visible ? '1' : '0';
    }
  }

  private updatePeerLabels(): void {
    if (this.peers.size === 0) return;
    const point = new Vector3();
    for (const label of this.peers.values()) {
      point.copy(label.anchor).project(this.stage.camera);
      const visible = point.z < 1 && Math.abs(point.x) <= 1.05 && Math.abs(point.y) <= 1.05;
      label.element.hidden = !visible || this.showcase;
      if (label.element.hidden) continue;
      const x = ((point.x + 1) / 2) * this.stage.width;
      const y = ((1 - point.y) / 2) * this.stage.height;
      label.element.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
  }

  private createDistrictLabels(city: CityInstance): void {
    for (const index of landmarkDistricts(city.layout)) {
      const district = city.layout.districts[index];
      if (!district) continue;
      const element = h(
        'div',
        { class: 'district-label' },
        h('bdi', { text: district.name, attrs: { dir: 'ltr' } }),
      );
      element.hidden = true;
      this.labelLayer.appendChild(element);
      const x = city.offsetX + district.x + district.w / 2;
      const z = district.z + district.d / 2;
      this.districtLabels.push({
        element,
        anchor: new Vector3(x, district.topY, z),
        edges: [
          new Vector3(x + district.w / 2, district.topY, z),
          new Vector3(x, district.topY, z + district.d / 2),
        ],
        width: 0,
        height: 0,
      });
    }
    this.pointerDirty = true;
  }

  /**
   * Name the districts that are on screen and big enough to matter, without
   * overlaps; a district filling the view (the visitor is inside it) or a
   * speck in the distance goes unnamed.
   */
  private updateDistrictLabels(): void {
    if (this.districtLabels.length === 0) return;
    const enabled = this.look.labels && !this.showcase;
    const { width, height, camera } = this.stage;
    const point = new Vector3();
    const edge = new Vector3();
    const spots: ({ x: number; y: number } | null)[] = [];
    const boxes: (ScreenBox | null)[] = this.districtLabels.map((label) => {
      spots.push(null);
      if (!enabled) return null;
      point.copy(label.anchor).project(camera);
      if (point.z > 1 || Math.abs(point.x) > 1.02 || Math.abs(point.y) > 1.02) return null;
      let span = 0;
      for (const corner of label.edges) {
        edge.copy(corner).project(camera);
        span = Math.max(
          span,
          (Math.abs(edge.x - point.x) * width) / 2,
          (Math.abs(edge.y - point.y) * height) / 2,
        );
      }
      if (span < 34 || span > Math.min(width, height) * 0.55) return null;
      if (label.width === 0) {
        label.element.hidden = false;
        label.width = label.element.offsetWidth;
        label.height = label.element.offsetHeight;
      }
      const x = ((point.x + 1) / 2) * width;
      const y = ((1 - point.y) / 2) * height;
      spots[spots.length - 1] = { x, y };
      return { x: x - label.width / 2, y: y - label.height, w: label.width, h: label.height };
    });
    const kept = placeLabels(boxes);
    this.districtLabels.forEach((label, index) => {
      const spot = spots[index];
      const show = kept[index] === true && spot !== null && spot !== undefined;
      label.element.hidden = !show;
      if (show) {
        label.element.style.transform = `translate(${spot.x}px, ${spot.y}px) translate(-50%, -100%)`;
      }
    });
  }

  private pickAt(clientX: number, clientY: number): Hit | null {
    if (this.cities.length === 0) {
      return null;
    }
    const rect = this.stage.renderer.domElement.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    return this.nearestHit(this.raycaster.ray);
  }

  private nearestHit(worldRay: Ray): Hit | null {
    let best: Hit | null = null;
    for (const city of this.cities) {
      // Each city picks in its own frame: shift the ray instead of every box.
      const ray = worldRay.clone();
      ray.origin.x -= city.offsetX;
      const target = city.view.pick(ray);
      if (target) {
        const distance = ray.origin.distanceTo(target.point);
        if (!best || distance < best.distance) {
          best = { instance: city, target, distance };
        }
      }
    }
    return best;
  }

  private updateHover(): void {
    if (this.anchor) return;
    const pointer = this.pointer;
    const hit = pointer ? this.pickAt(pointer.x, pointer.y) : null;
    for (const city of this.cities) {
      city.view.setHovered(
        hit?.instance === city && hit.target.kind === 'building' ? hit.target.building.id : null,
      );
    }
    this.stage.requestRender();
    if (!pointer || !hit) {
      this.tooltip.hide();
      return;
    }
    const { instance, target } = hit;
    const label =
      this.cities.length > 1
        ? (this.labels[this.cities.indexOf(instance)]?.element.textContent ?? '')
        : '';
    const title = (text: string): HTMLElement =>
      h('div', {
        class: 'tooltip-title bidi',
        text: joinList([label, text]),
        attrs: { dir: 'auto' },
      });
    if (target.kind === 'building') {
      const building = target.building;
      this.tooltip.show(
        pointer.x,
        pointer.y,
        title(building.fileCount > 1 ? building.dir : building.path),
        rowsTable(buildingRows(building, instance.describe(building))),
      );
      return;
    }
    const district = instance.layout.districts[target.index];
    if (!district) {
      this.tooltip.hide();
      return;
    }
    this.tooltip.show(
      pointer.x,
      pointer.y,
      title(district.path === '' ? t('info.root') : `${district.path}/`),
      rowsTable(districtRows(district)),
    );
  }

  private click(clientX: number, clientY: number): void {
    const hit = this.pickAt(clientX, clientY);
    if (hit?.target.kind === 'building') {
      this.select(hit.instance, hit.target.building);
      return;
    }
    if (hit?.target.kind === 'district') {
      const district = hit.instance.layout.districts[hit.target.index];
      if (district && district.depth > 0) {
        const x = hit.instance.offsetX;
        this.rig.focus({
          minX: district.x + x,
          minY: district.baseY,
          minZ: district.z,
          maxX: district.x + district.w + x,
          maxY: district.topY + Math.min(district.w, district.d) * 0.3,
          maxZ: district.z + district.d,
        });
      }
    }
    this.select(null, null);
  }
}
