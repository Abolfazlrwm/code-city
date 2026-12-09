import { Raycaster, Vector2, Vector3 } from 'three';
import type { InstancedMesh } from 'three';
import type { CityLayout } from '../layout/cityLayout.ts';
import type { ActivityData } from '../model/activity.ts';
import { NO_ACTIVITY } from '../model/activity.ts';
import type { Building, CityModel } from '../model/cityModel.ts';
import type { HeightScale } from '../model/metrics.ts';
import { t } from '../i18n/i18n.ts';
import { CameraRig } from '../render/cameraRig.ts';
import type { PickTarget } from '../render/cityView.ts';
import { CityView } from '../render/cityView.ts';
import { createPlaceholderSkyline } from '../render/placeholder.ts';
import { Stage } from '../render/stage.ts';
import type { InfoRow } from '../ui/buildingInfo.ts';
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
  private placeholder: InstancedMesh | null;
  private activity: ActivityData = NO_ACTIVITY;
  private pointer: { x: number; y: number } | null = null;
  private pointerDirty = false;
  private press: { x: number; y: number; time: number } | null = null;

  constructor(container: HTMLElement) {
    this.stage = new Stage(container);
    this.rig = new CameraRig(this.stage);
    document.body.appendChild(this.tooltip.element);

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
    this.rig.frame(new Vector3(0, 0, 0), view.radius);
    this.stage.requestRender();
    return view;
  }

  clearCity(): void {
    this.view?.dispose();
    this.view = null;
    this.tooltip.hide();
    this.onSelect?.(null);
    this.stage.requestRender();
  }

  setActivity(activity: ActivityData): void {
    this.activity = activity;
    this.pointerDirty = true;
  }

  setHeightScale(scale: HeightScale): void {
    this.view?.setHeightScale(scale);
    this.stage.requestRender();
  }

  /** Re-read line counts (after exact counts arrived) and redraw. */
  refreshHeights(): void {
    this.view?.refreshHeights();
    this.stage.requestRender();
  }

  /** Select a building programmatically and fly to it. */
  select(building: Building | null): void {
    const view = this.view;
    if (!view) {
      return;
    }
    view.setSelected(building ? building.id : null);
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
        rowsTable(
          buildingRows(building, {
            activity: this.activity.byPath.get(building.path),
            windowStart: this.activity.windowStart,
            now: Date.now(),
          }),
        ),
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
