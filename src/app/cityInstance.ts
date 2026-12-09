import { Group } from 'three';
import type { DependencyGraph } from '../analysis/dependencyGraph.ts';
import { EMPTY_GRAPH } from '../analysis/dependencyGraph.ts';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { ActivityData } from '../model/activity.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import type { AgeInfo } from '../model/age.ts';
import { NO_AGE } from '../model/age.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import { fireLevel, glowLevel } from '../model/glow.ts';
import type { HeightScale } from '../model/metrics.ts';
import { CityView } from '../render/cityView.ts';
import type { Palette } from '../render/look.ts';
import type { FireSite } from '../render/fire.ts';
import { FireLayer } from '../render/fire.ts';
import { RoadsView } from '../render/roadsView.ts';
import type { ActivityContext } from '../ui/buildingInfo.ts';

/**
 * One city on the stage: its view, roads and fires plus everything known
 * about it (activity, age, dependencies). Placed at `offsetX` so two cities
 * can stand side by side in compare mode.
 */
export class CityInstance {
  readonly group = new Group();
  readonly view: CityView;
  readonly roads = new RoadsView();
  readonly fire = new FireLayer();
  readonly offsetX: number;

  private activity: ActivityData = NO_ACTIVITY;
  private age: AgeInfo = NO_AGE;
  private graph: DependencyGraph = EMPTY_GRAPH;
  private roadsVisible = true;
  private lifeEffects = true;
  private timeTravelActive = false;
  private selectedId: number | null = null;
  private route: readonly (readonly [number, number])[] | null = null;

  constructor(model: CityModel, layout: CityLayout, heightScale: HeightScale, offsetX = 0) {
    this.view = new CityView(model, layout, heightScale);
    this.offsetX = offsetX;
    this.group.position.x = offsetX;
    this.group.add(this.view.group, this.roads.group, this.fire.points);
  }

  get model(): CityModel {
    return this.view.model;
  }

  get layout(): CityLayout {
    return this.view.layout;
  }

  get activityData(): ActivityData {
    return this.activity;
  }

  get ageInfo(): AgeInfo {
    return this.age;
  }

  get dependencies(): DependencyGraph {
    return this.graph;
  }

  get selectedBuilding(): Building | null {
    return this.selectedId === null ? null : (this.model.buildings[this.selectedId] ?? null);
  }

  get burning(): boolean {
    return this.fire.burning && this.lifeEffects && !this.timeTravelActive;
  }

  setActivity(activity: ActivityData): void {
    this.activity = activity;
    this.applyLife();
  }

  setAge(age: AgeInfo): void {
    this.age = age;
    this.applyLife();
  }

  setDependencies(graph: DependencyGraph): void {
    this.graph = graph;
    this.rebuildRoads();
  }

  /** Visual style of the buildings and platforms. */
  setPalette(palette: Palette): void {
    this.view.setPalette(palette);
  }

  /** 0 by day, 1 at night: lamps and beacons follow the sky. */
  setNight(night: number): void {
    this.view.setNight(night);
  }

  setStreetsVisible(visible: boolean): void {
    this.view.setStreetsVisible(visible);
  }

  setRoadsVisible(visible: boolean): void {
    this.roadsVisible = visible;
    this.roads.setVisible(visible && !this.timeTravelActive);
  }

  setRoadResolution(width: number, height: number): void {
    this.roads.setResolution(width, height);
  }

  setLifeEffects(enabled: boolean): void {
    this.lifeEffects = enabled;
    this.fire.setVisible(enabled && !this.timeTravelActive);
  }

  /** Roads and fires describe today; hide them while history plays. */
  setTimeTravelActive(active: boolean): void {
    this.timeTravelActive = active;
    this.roads.setVisible(this.roadsVisible && !active);
    this.applyLife();
  }

  setHeightScale(scale: HeightScale): void {
    this.view.setHeightScale(scale);
    this.rebuildRoads();
    this.applyLife(); // flames sit on roofs
  }

  /** Re-read line counts (after exact counts arrived). */
  refreshHeights(): void {
    this.view.refreshHeights();
    this.rebuildRoads();
    this.applyLife();
  }

  setSelected(id: number | null): void {
    this.selectedId = id;
    this.view.setSelected(id);
    this.roads.setFocus(id, this.layout, (buildingId) => this.view.heightOf(buildingId));
  }

  /** Colour buildings by an architecture lens (RGB per building id) or by language (null). */
  setLens(colors: Float32Array | null): void {
    this.view.setLens(colors);
  }

  /** Single out some buildings; the rest fade (null shows all). */
  setSpotlight(ids: Iterable<number> | null): void {
    this.view.setSpotlight(ids);
  }

  /** Let traffic flow along the roads (false holds it still). */
  setTraffic(enabled: boolean): void {
    this.roads.setTraffic(enabled);
  }

  /** Advance traffic; returns whether a frame should be drawn. */
  tickTraffic(delta: number): boolean {
    return this.roads.tickTraffic(delta);
  }

  /** Draw these import links ([importer, imported] building ids) on top of the roads. */
  setRoute(edges: readonly (readonly [number, number])[] | null): void {
    this.route = edges;
    this.roads.setRoute(edges, this.layout, (buildingId) => this.view.heightOf(buildingId));
  }

  /** Shader clock and flame animation. */
  animate(seconds: number, viewportHeight: number): void {
    this.view.setTime(seconds);
    this.fire.update(seconds, viewportHeight);
  }

  /** Context for describing a building (tooltip and selection card share it). */
  describe(building: Building): ActivityContext {
    const ruin = this.view.isRuin(building.id);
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

  /** Abandoned buildings, ruins and fires today. */
  get lifeStats(): { abandoned: number; ruins: number; fires: number } {
    let ruins = 0;
    let fires = 0;
    for (const building of this.model.buildings) {
      if (!building.atHead) {
        ruins++;
      }
      if (fireLevel(this.activity.byPath.get(building.path)?.fixes ?? 0) > 0) {
        fires++;
      }
    }
    return { abandoned: this.age.abandoned.size, ruins, fires };
  }

  dispose(): void {
    this.view.dispose();
    this.roads.dispose();
    this.fire.dispose();
    this.group.removeFromParent();
  }

  private rebuildRoads(): void {
    const heightOf = (id: number) => this.view.heightOf(id);
    this.roads.build(this.layout, heightOf, this.graph);
    this.roads.setFocus(this.selectedId, this.layout, heightOf);
    this.roads.setRoute(this.route, this.layout, heightOf);
  }

  /** Re-derive glow, decay and fire for every building from activity and age. */
  private applyLife(): void {
    const view = this.view;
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
    this.fire.setSites(sites);
    this.fire.setVisible(this.lifeEffects && !this.timeTravelActive);
  }
}
