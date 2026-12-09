import { Raycaster, Vector2, Vector3 } from 'three';
import type { InstancedMesh } from 'three';
import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import { EMPTY_GRAPH } from '../analysis/dependencyGraph.ts';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { ActivityData } from '../model/activity.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { fireLevel, glowLevel } from '../model/glow.ts';
import type { HeightScale } from '../model/metrics.ts';
import type { AgeInfo } from '../model/age.ts';
import { NO_AGE } from '../model/age.ts';
import type { Weather } from '../model/ci.ts';
import { t } from '../i18n/i18n.ts';
import { CameraRig } from '../render/cameraRig.ts';
import type { PickTarget } from '../render/cityView.ts';
import { CityView } from '../render/cityView.ts';
import { createPlaceholderSkyline } from '../render/placeholder.ts';
import type { FireSite } from '../render/fire.ts';
import { FireLayer } from '../render/fire.ts';
import { RoadsView } from '../render/roadsView.ts';
import { WeatherSystem } from '../render/weather.ts';
import { Stage } from '../render/stage.ts';
import type { ActivityContext, InfoRow } from '../ui/buildingInfo.ts';
import { buildingRows, districtRows } from '../ui/buildingInfo.ts';
import { h } from '../ui/dom.ts';
import { Tooltip } from '../ui/tooltip.ts';

const CLICK_SLOP_PX = 6;
const CLICK_MAX_MS = 500;

function rowsTable(rows: readonly InfoRow[]): HTMLElement {
  return h(
    'dl',
    { class: 'info-rows' },
    ...rows.flatMap((row) => [h('dt', { text: row.label }), h('dd', { text: row.value })]),
  );
}

/**
 * Owns the 3D stage and the city currently shown in it, and turns pointer
 * input into hover tooltips and click-to-focus.
 */
export class CityScene {
  readonly stage: Stage;
  readonly rig: CameraRig;
  /** Called when the selection changes (null = nothing selected). */
  onSelect: ((building: Building | null) => void) | null = null;

  private readonly tooltip = new Tooltip();
  private readonly raycaster = new Raycaster();
  private readonly ndc = new Vector2();
  private view: CityView | null = null;
  private roads: RoadsView | null = null;
  private graph: DependencyGraph = EMPTY_GRAPH;
  private roadsVisible = true;
  private stopRoadResize: (() => void) | null = null;
  private selectedId: number | null = null;
  private placeholder: InstancedMesh | null;
  private activity: ActivityData = NO_ACTIVITY;
  private age: AgeInfo = NO_AGE;
  private readonly weather: WeatherSystem;
  private fire: FireLayer | null = null;
  private lifeEffects = true;
  private timeTravelActive = false;
  private clock = 0;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private pointer: { x: number; y: number } | null = null;
  private pointerDirty = false;
  private press: { x: number; y: number; time: number } | null = null;

  constructor(container: HTMLElement) {
    this.stage = new Stage(container);
    this.rig = new CameraRig(this.stage);
    this.weather = new WeatherSystem(this.stage);
    this.weather.onWindowIntensity = (intensity) => {
      this.view?.setWindowIntensity(intensity);
    };
    document.body.appendChild(this.tooltip.element);
    window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', (event) => {
      this.reducedMotion = event.matches;
    });
    // Flames flicker while something burns (frozen for reduced motion).
    this.stage.onFrame((delta) => {
      const burning = this.fire?.burning === true && this.lifeEffects && !this.timeTravelActive;
      if (!burning || this.reducedMotion) {
        return false;
      }
      this.clock += delta;
      this.view?.setTime(this.clock);
      this.fire?.update(this.clock, this.stage.height);
      return true;
    });

    this.placeholder = createPlaceholderSkyline();
    this.stage.scene.add(this.placeholder);
    this.stage.controls.autoRotate = true;
    this.stage.controls.autoRotateSpeed = 0.4;

    const canvas = this.stage.renderer.domElement;
    canvas.addEventListener('pointermove', (event) => {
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
      if (
        press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) < CLICK_SLOP_PX &&
        performance.now() - press.time < CLICK_MAX_MS
      ) {
        this.click(event.clientX, event.clientY);
      }
    });
    // The building under a resting pointer changes while the camera moves.
    this.stage.controls.addEventListener('change', () => {
      this.pointerDirty = true;
    });
    this.stage.onFrame(() => {
      if (this.pointerDirty) {
        this.pointerDirty = false;
        this.updateHover();
      }
      return false;
    });
  }

  get currentView(): CityView | null {
    return this.view;
  }

  showCity(model: CityModel, layout: CityLayout, heightScale: HeightScale): CityView {
    this.clearCity();
    if (this.placeholder) {
      this.placeholder.removeFromParent();
      this.placeholder.geometry.dispose();
      this.placeholder.dispose();
      this.placeholder = null;
    }
    this.stage.controls.autoRotate = false;
    this.stage.stopInertia();
    const view = new CityView(model, layout, heightScale);
    this.stage.scene.add(view.group);
    this.view = view;
    this.activity = NO_ACTIVITY;
    this.age = NO_AGE;
    this.graph = EMPTY_GRAPH;
    this.fire = new FireLayer();
    this.fire.update(this.clock, this.stage.height);
    this.stage.scene.add(this.fire.points);
    this.weather.setCitySize(view.radius, view.radius * 0.5);
    view.setWindowIntensity(this.weather.windowIntensity);
    const roads = new RoadsView();
    roads.setVisible(this.roadsVisible);
    this.roads = roads;
    this.stopRoadResize = this.stage.onResize((width, height) => {
      roads.setResolution(width, height);
    });
    this.stage.scene.add(roads.group);
    this.rig.frame(new Vector3(0, 0, 0), view.radius);
    this.stage.requestRender();
    return view;
  }

  clearCity(): void {
    this.view?.dispose();
    this.view = null;
    this.roads?.dispose();
    this.roads = null;
    this.fire?.dispose();
    this.fire = null;
    this.stopRoadResize?.();
    this.stopRoadResize = null;
    this.selectedId = null;
    this.tooltip.hide();
    this.onSelect?.(null);
    this.stage.requestRender();
  }

  setActivity(activity: ActivityData): void {
    this.activity = activity;
    this.pointerDirty = true;
    this.applyLife();
  }

  /** Abandoned buildings and ruins from the year-old probe. */
  setAge(age: AgeInfo): void {
    this.age = age;
    this.pointerDirty = true;
    this.applyLife();
  }

  /** Weather over the city (from CI). */
  setWeather(weather: Weather): void {
    this.weather.setWeather(weather);
  }

  /** Weather particles, clouds, lightning and fire on or off. */
  setLifeEffects(enabled: boolean): void {
    this.lifeEffects = enabled;
    this.weather.setEffectsEnabled(enabled);
    this.fire?.setVisible(enabled && !this.timeTravelActive);
    this.stage.requestRender();
  }

  /** Fires and roads describe today; hide them while history plays. */
  setTimeTravelActive(active: boolean): void {
    this.timeTravelActive = active;
    this.applyLife();
  }

  /** Context for describing a building (tooltip and selection card share it). */
  describe(building: Building): ActivityContext {
    const view = this.view;
    const ruin = view?.isRuin(building.id) === true;
    const removed = this.activity.removed.find((entry) => entry.path === building.path);
    return {
      activity: this.activity.byPath.get(building.path),
      windowStart: this.activity.windowStart,
      now: Date.now(),
      unchangedSince: this.age.abandoned.has(building.path) ? this.age.probeDate : null,
      ruin: ruin
        ? {
            deletedAt: removed?.exact === true ? removed.date : null,
            // A lower bound: the later of "not seen deleted before the window" and the probe.
            deletedAfter:
              removed && !removed.exact
                ? removed.date
                : this.age.deleted.has(building.path)
                  ? this.age.probeDate
                  : null,
          }
        : null,
    };
  }

  /** Numbers for the summary: abandoned buildings, ruins and fires today. */
  get lifeStats(): { abandoned: number; ruins: number; fires: number } {
    const view = this.view;
    if (!view) {
      return { abandoned: 0, ruins: 0, fires: 0 };
    }
    let ruins = 0;
    let fires = 0;
    for (const building of view.model.buildings) {
      if (!building.atHead) {
        ruins++;
      }
      if (fireLevel(this.activity.byPath.get(building.path)?.fixes ?? 0) > 0) {
        fires++;
      }
    }
    return { abandoned: this.age.abandoned.size, ruins, fires };
  }

  /** Re-derive glow, decay and fire for every building from activity and age. */
  private applyLife(): void {
    const view = this.view;
    if (!view) {
      return;
    }
    const now = Date.now();
    const glow = new Map<number, number>();
    const fire = new Map<number, number>();
    for (const [path, fileActivity] of this.activity.byPath) {
      const building = view.model.buildingForFile.get(path);
      if (!building) {
        continue;
      }
      // A block glows (and burns) like its most active member file.
      glow.set(building.id, Math.max(glow.get(building.id) ?? 0, glowLevel(fileActivity, now)));
      const flames = fireLevel(fileActivity.fixes);
      if (flames > 0) {
        fire.set(building.id, Math.max(fire.get(building.id) ?? 0, flames));
      }
    }
    const abandoned = (building: Building) =>
      building.fileCount === 1 && this.age.abandoned.has(building.path);
    view.setGlow((building) =>
      abandoned(building) ? 0 : (glow.get(building.id) ?? glowLevel(undefined, now)),
    );
    view.setDecay((building) => (abandoned(building) ? 1 : 0));
    view.setFire((building) => (this.timeTravelActive ? 0 : (fire.get(building.id) ?? 0)));

    const sites: FireSite[] = [];
    if (!this.timeTravelActive) {
      for (const [id, intensity] of fire) {
        const box = view.buildingBox(id);
        if (box && box.maxY > box.minY) {
          sites.push({
            x: (box.minX + box.maxX) / 2,
            z: (box.minZ + box.maxZ) / 2,
            y: box.maxY,
            w: box.maxX - box.minX,
            d: box.maxZ - box.minZ,
            intensity,
            seed: id + 1,
          });
        }
      }
    }
    this.fire?.setSites(sites);
    this.fire?.setVisible(this.lifeEffects && !this.timeTravelActive);
    this.stage.requestRender();
  }

  /** Show dependency roads for this graph. */
  setDependencies(graph: DependencyGraph): void {
    this.graph = graph;
    this.rebuildRoads();
  }

  get dependencies(): DependencyGraph {
    return this.graph;
  }

  /** The selected building, if any. */
  get selectedBuilding(): Building | null {
    const id = this.selectedId;
    return id === null ? null : (this.view?.model.buildings[id] ?? null);
  }

  setRoadsVisible(visible: boolean): void {
    this.roadsVisible = visible;
    this.roads?.setVisible(visible);
    this.stage.requestRender();
  }

  setHeightScale(scale: HeightScale): void {
    this.view?.setHeightScale(scale);
    this.rebuildRoads();
    this.applyLife(); // flames sit on roofs
  }

  /** Re-read line counts (after exact counts arrived) and redraw. */
  refreshHeights(): void {
    this.view?.refreshHeights();
    this.rebuildRoads();
    this.applyLife();
  }

  /** Select a building programmatically and fly to it. */
  select(building: Building | null): void {
    const view = this.view;
    if (!view) {
      return;
    }
    view.setSelected(building ? building.id : null);
    this.selectedId = building ? building.id : null;
    this.roads?.setFocus(this.selectedId, view.layout, (id) => view.heightOf(id));
    if (building) {
      const box = view.buildingBox(building.id);
      if (box) {
        this.rig.focus(box);
      }
    }
    this.onSelect?.(building);
    this.stage.requestRender();
  }

  /** Fly back to the overview of the whole city. */
  resetCamera(): void {
    if (this.view) {
      this.rig.frame(new Vector3(0, 0, 0), this.view.radius);
    }
  }

  private rebuildRoads(): void {
    const view = this.view;
    const roads = this.roads;
    if (view && roads) {
      const heightOf = (id: number) => view.heightOf(id);
      roads.build(view.layout, heightOf, this.graph);
      roads.setFocus(this.selectedId, view.layout, heightOf);
    }
    this.stage.requestRender();
  }

  activityFor(path: string) {
    return this.activity.byPath.get(path);
  }

  get activityData(): ActivityData {
    return this.activity;
  }

  private pickAt(clientX: number, clientY: number): PickTarget | null {
    const view = this.view;
    if (!view) {
      return null;
    }
    const rect = this.stage.renderer.domElement.getBoundingClientRect();
    this.ndc.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.ndc, this.stage.camera);
    return view.pick(this.raycaster.ray);
  }

  private updateHover(): void {
    const pointer = this.pointer;
    const target = pointer ? this.pickAt(pointer.x, pointer.y) : null;
    this.view?.setHovered(target?.kind === 'building' ? target.building.id : null);
    this.stage.requestRender();
    if (!pointer || !target) {
      this.tooltip.hide();
      return;
    }
    if (target.kind === 'building') {
      const building = target.building;
      this.tooltip.show(
        pointer.x,
        pointer.y,
        h('div', {
          class: 'tooltip-title',
          text: building.fileCount > 1 ? building.dir : building.path,
        }),
        rowsTable(buildingRows(building, this.describe(building))),
      );
      return;
    }
    const district = this.view?.layout.districts[target.index];
    if (!district) {
      this.tooltip.hide();
      return;
    }
    this.tooltip.show(
      pointer.x,
      pointer.y,
      h('div', {
        class: 'tooltip-title',
        text: district.path === '' ? t('info.root') : `${district.path}/`,
      }),
      rowsTable(districtRows(district)),
    );
  }

  private click(clientX: number, clientY: number): void {
    const target = this.pickAt(clientX, clientY);
    if (target?.kind === 'building') {
      this.select(target.building);
      return;
    }
    if (target?.kind === 'district' && this.view) {
      const district = this.view.layout.districts[target.index];
      if (district && district.depth > 0) {
        this.rig.focus({
          minX: district.x,
          minY: district.baseY,
          minZ: district.z,
          maxX: district.x + district.w,
          maxY: district.topY + Math.min(district.w, district.d) * 0.3,
          maxZ: district.z + district.d,
        });
      }
    }
    this.select(null);
  }
}
