import { Vector3 } from 'three';
import type { Bookmark, Peer, SessionState, Vec3 } from '../collab/protocol.ts';
import type { SessionClient } from '../collab/session.ts';
import type { SessionPanel, SessionPanelHost } from '../collab/sessionPanel.ts';
import type { TransportStatus } from '../collab/transport.ts';
import { t } from '../i18n/i18n.ts';
import { reducedMotion } from '../render/motion.ts';
import { h } from '../ui/dom.ts';
import type { CityInstance } from './cityInstance.ts';
import type { CityScene, PeerMarker } from './cityScene.ts';
import type { Route, SessionLink } from './router.ts';
import { formatRoute, parseRoute, parseSession, TIME_SUFFIX, withSession } from './router.ts';

/** Where this explorer is, as far as the session is concerned. */
export interface SessionCity {
  /** The route on stage (`#/gallery/redis/redis`; `~time` is appended during time travel). */
  readonly key: string;
  /** The single city on stage; null in a side-by-side comparison. */
  readonly instance: CityInstance | null;
}

export interface SessionControlOptions {
  /** Place the session card (in the side panel). */
  readonly mount: (card: HTMLElement) => void;
  /** Place the "following" banner over the city. */
  readonly overlay: (banner: HTMLElement) => void;
  readonly scene: CityScene;
  readonly city: () => SessionCity | null;
  /** The selected file, if any. */
  readonly selected: () => string | null;
  /** The shareable hash of what is on screen (no tour, no camera view). */
  readonly shareHash: () => string;
  /** Select a file's building and fly to it. */
  readonly showFile: (path: string) => void;
  readonly onChange: (active: boolean) => void;
  /** Make the card visible (on phones it lives in a sheet that may be folded away). */
  readonly reveal: () => void;
  /** Its code could not be downloaded (the next attempt tries again). */
  readonly onLoadError: (error: unknown) => void;
}

/** What the lazily loaded session code provides. */
interface Runtime {
  createClient(link: SessionLink, self: Peer, city: string): SessionClient;
  createPanel(host: SessionPanelHost): SessionPanel;
  randomId(): string;
  colorFor(id: string): string;
}

/** Something to do once the explorer arrives in another city. */
type Arrival =
  | { readonly kind: 'follow'; readonly peer: string }
  | { readonly kind: 'view'; readonly bookmark: Bookmark }
  | { readonly kind: 'file'; readonly path: string };

const NAME_KEY = 'codecity:explorer';
export { TIME_SUFFIX } from './router.ts';
const PATH_LIMIT = 400;
/** Presence goes out at most this often while the camera moves (guides: smoother). */
const PRESENCE_MS = 250;
const GUIDE_PRESENCE_MS = 100;

function storage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function round(vector: Vector3): Vec3 {
  const r = (value: number): number => Math.round(value * 100) / 100;
  return { x: r(vector.x), y: r(vector.y), z: r(vector.z) };
}

/** The route part of a session city (time travel happens in the same place). */
export function baseCity(key: string): string {
  return key.endsWith(TIME_SUFFIX) ? key.slice(0, -TIME_SUFFIX.length) : key;
}

/** A city another explorer reported, as a route this app can open (null: not one). */
export function visitableRoute(key: string): Route | null {
  const route = parseRoute(baseCity(key));
  return route.kind === 'repo' ||
    route.kind === 'compare' ||
    (route.kind === 'gallery' && route.repo !== null)
    ? route
    : null;
}

/** "redis/redis", "vite ↔ rollup", "redis/redis, time travel". */
export function describeCity(key: string): string {
  const route = parseRoute(baseCity(key));
  let name: string;
  switch (route.kind) {
    case 'repo':
      name = `${route.repo.owner}/${route.repo.name}`;
      break;
    case 'gallery':
      name = route.repo ? `${route.repo.owner}/${route.repo.name}` : t('session.galleryPage');
      break;
    case 'compare':
      name = `${route.left.owner}/${route.left.name} ↔ ${route.right.owner}/${route.right.name}`;
      break;
    case 'home':
      name = t('session.startPage');
      break;
  }
  return key.endsWith(TIME_SUFFIX) ? t('session.inTimeTravel', { city: name }) : name;
}

/** The innermost district under a point on the ground (local to the city). */
export function districtAt(instance: CityInstance | null, point: Vector3): string | null {
  if (!instance) return null;
  const x = point.x - instance.offsetX;
  const z = point.z;
  let best: { path: string; area: number } | null = null;
  for (const district of instance.layout.districts) {
    if (x < district.x || x > district.x + district.w) continue;
    if (z < district.z || z > district.z + district.d) continue;
    const area = district.w * district.d;
    if (!best || area < best.area) best = { path: district.path, area };
  }
  return best && best.path.length <= PATH_LIMIT ? best.path : null;
}

/** The roof of a file's building, in world units. */
function roofOf(instance: CityInstance, path: string): Vec3 | null {
  const building =
    instance.model.buildingForFile.get(path) ?? instance.model.buildingByPath.get(path);
  const box = building ? instance.view.buildingBox(building.id) : null;
  if (!box) return null;
  return {
    x: instance.offsetX + (box.minX + box.maxX) / 2,
    y: box.maxY + 0.6,
    z: (box.minZ + box.maxZ) / 2,
  };
}

let defaultName: string | null = null;

/**
 * Exploring together: a session named in the address (`?session=…`) that
 * other tabs of this browser, or other devices through a relay, can join.
 * Shows where everyone looks, lets explorers follow each other's camera or
 * guide the group, and shares saved views and notes. Nothing is stored on a
 * server: the session lives as long as its explorers do (see ADR 0011).
 */
export class SessionControl {
  private readonly options: SessionControlOptions;
  private runtime: Runtime | null = null;
  private loading: Promise<Runtime> | null = null;
  private panel: SessionPanel | null = null;
  private readonly banner: HTMLElement;
  private readonly bannerText = h('span', { class: 'follow-banner-text' });
  private client: SessionClient | null = null;
  private link: SessionLink | null = null;
  private status: TransportStatus = 'connecting';
  private generation = 0;
  private leading = false;
  private following: string | null = null;
  private followedName = '';
  /** Following because they chose to guide: stops when they stop. */
  private followingGuide = false;
  private leaders = new Set<string>();
  private arrival: Arrival | null = null;
  private presenceTimer: number | null = null;
  private lastPresence = Number.NEGATIVE_INFINITY;
  private renderTimer: number | null = null;
  private readonly goalPosition = new Vector3();
  private readonly goalTarget = new Vector3();

  constructor(options: SessionControlOptions) {
    this.options = options;
    this.banner = h(
      'div',
      { class: 'follow-banner', attrs: { role: 'status' } },
      h('span', { class: 'session-dot', attrs: { 'aria-hidden': 'true' } }),
      this.bannerText,
      h('span', { class: 'follow-banner-hint', i18n: 'session.followHint' }),
      h('button', {
        class: 'button ghost',
        i18n: 'session.stopFollowing',
        attrs: { type: 'button' },
        on: {
          click: () => {
            this.stopFollowing();
          },
        },
      }),
    );
    this.banner.hidden = true;
    options.overlay(this.banner);
    const { stage } = options.scene;
    stage.controls.addEventListener('change', () => {
      this.schedulePresence();
    });
    // Grabbing the camera means looking around on one's own.
    stage.controls.addEventListener('start', () => {
      this.stopFollowing();
    });
    stage.onFrame((delta) => this.followStep(delta));
    // Say goodbye when the tab goes away; come back if it is restored.
    window.addEventListener('pagehide', () => {
      this.client?.close();
      this.client = null;
    });
    window.addEventListener('pageshow', (event) => {
      const link = this.link;
      if (event.persisted && link) {
        this.link = null;
        void this.join(link);
      }
    });
  }

  get active(): boolean {
    return this.link !== null;
  }

  /** Start a session (or show the current one). */
  toggle(): void {
    if (this.link) this.showCard();
    else void this.start();
  }

  private showCard(): void {
    this.options.reveal();
    this.panel?.focus();
  }

  async start(): Promise<void> {
    if (this.link) return;
    let runtime: Runtime;
    try {
      runtime = await this.load();
    } catch (error) {
      this.options.onLoadError(error);
      return;
    }
    const link: SessionLink = { id: runtime.randomId(), relay: null };
    window.history.replaceState(null, '', withSession(window.location.hash, link));
    await this.join(link);
    this.panel?.say(t('session.started'));
    this.showCard();
  }

  /** The address changed: join the session it names, or keep the current one in it. */
  routeChanged(): void {
    const hash = window.location.hash;
    const link = parseSession(hash);
    if (link) {
      if (link.id !== this.link?.id || link.relay !== this.link.relay) void this.join(link);
      return;
    }
    if (this.link) window.history.replaceState(null, '', withSession(hash, this.link));
  }

  async join(link: SessionLink): Promise<void> {
    this.disconnect();
    this.link = link;
    const generation = ++this.generation;
    let runtime: Runtime;
    try {
      runtime = await this.load();
    } catch (error) {
      if (generation === this.generation) this.link = null;
      this.options.onLoadError(error);
      return;
    }
    if (generation !== this.generation) return;
    const panel = this.ensurePanel(runtime);
    const id = runtime.randomId();
    const city = this.options.city();
    const client = runtime.createClient(
      link,
      { id, name: this.name(), color: runtime.colorFor(id) },
      city?.key ?? '#/',
    );
    this.client = client;
    client.onStatus((status) => {
      this.status = status;
      this.queueRender();
    });
    client.onChange((state) => {
      this.stateChanged(state);
    });
    panel.element.hidden = false;
    this.sendPresence();
    this.options.onChange(true);
    this.render();
  }

  /** Leave the session: the others see this explorer go at once. */
  leave(): void {
    this.generation++;
    this.disconnect();
    this.link = null;
    this.arrival = null;
    if (this.panel) this.panel.element.hidden = true;
    window.history.replaceState(null, '', withSession(window.location.hash, null));
    this.options.onChange(false);
  }

  /** A city appeared, changed or went away. */
  cityChanged(): void {
    if (!this.client) return;
    this.sendPresence();
    this.arrive();
    this.updateMarkers();
    this.queueRender();
  }

  /** The visitor selected a building (or nothing). */
  selectionChanged(): void {
    if (!this.client) return;
    this.schedulePresence();
    this.queueRender();
  }

  /** The visitor moved the camera themselves (keys, reset, a click in the city). */
  stopFollowing(): void {
    if (this.following === null) return;
    this.following = null;
    this.followingGuide = false;
    this.queueRender();
  }

  /** New language: redraw the card. */
  refresh(): void {
    this.panel?.refresh();
    this.render();
  }

  private name(): string {
    const stored = storage()?.getItem(NAME_KEY)?.trim();
    if (stored) return stored.slice(0, 32);
    defaultName ??= t('session.defaultName', { number: 10 + Math.floor(Math.random() * 90) });
    return defaultName;
  }

  private load(): Promise<Runtime> {
    if (this.runtime) return Promise.resolve(this.runtime);
    this.loading ??= Promise.all([
      import('../collab/session.ts'),
      import('../collab/transport.ts'),
      import('../collab/protocol.ts'),
      import('../collab/sessionPanel.ts'),
    ]).then(
      ([session, transport, protocol, panel]) => {
        const runtime: Runtime = {
          createClient: (link, self, city) =>
            new session.SessionClient({
              transport: link.relay
                ? new transport.RelayTransport(link.relay, link.id)
                : new transport.BroadcastTransport(link.id),
              self,
              city,
            }),
          createPanel: (host) => new panel.SessionPanel(host),
          randomId: () => protocol.randomId(),
          colorFor: (id) => protocol.colorFor(id),
        };
        this.runtime = runtime;
        return runtime;
      },
      (error: unknown) => {
        this.loading = null;
        throw error;
      },
    );
    return this.loading;
  }

  private ensurePanel(runtime: Runtime): SessionPanel {
    if (this.panel) return this.panel;
    const panel = runtime.createPanel({
      copyInvite: () => this.copyInvite(),
      rename: (name) => {
        const clean = name.trim().slice(0, 32);
        if (clean === '') return;
        try {
          storage()?.setItem(NAME_KEY, clean);
        } catch {
          // Private mode: the name lasts for this visit.
        }
        this.client?.rename(clean);
        this.queueRender();
      },
      setLeading: (on) => {
        this.leading = on;
        if (on) this.stopFollowing();
        this.sendPresence();
        this.panel?.say(on ? t('session.guideOn') : '');
        this.queueRender();
      },
      follow: (peer) => {
        if (peer === null) this.stopFollowing();
        else this.follow(peer, false);
      },
      goTo: (peer) => {
        this.goTo(peer);
      },
      saveView: () => {
        this.saveView();
      },
      flyTo: (bookmark) => {
        this.flyTo(bookmark);
      },
      remove: (kind, id) => {
        this.client?.remove(kind, id);
      },
      addNote: (text) => {
        const path = this.options.selected();
        if (path !== null && path.length <= PATH_LIMIT) this.client?.addAnnotation(path, text);
      },
      showFile: (path) => {
        this.showFile(path);
      },
      useRelay: (relay) => this.useRelay(relay),
      leave: () => {
        this.leave();
      },
    });
    this.panel = panel;
    this.options.mount(panel.element);
    return panel;
  }

  private disconnect(): void {
    if (this.presenceTimer !== null) window.clearTimeout(this.presenceTimer);
    this.presenceTimer = null;
    this.client?.close();
    this.client = null;
    this.status = 'connecting';
    this.leading = false;
    this.following = null;
    this.followingGuide = false;
    this.leaders = new Set();
    this.options.scene.setPeerMarkers([]);
    this.banner.hidden = true;
  }

  private inviteUrl(): string {
    const link = this.link;
    const hash = link ? withSession(this.options.shareHash(), link) : this.options.shareHash();
    return `${window.location.origin}${window.location.pathname}${hash}`;
  }

  private async copyInvite(): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(this.inviteUrl());
      return true;
    } catch {
      return false;
    }
  }

  /** Move the session to a relay (or back to this browser); false when the address is unusable. */
  private useRelay(relay: string | null): boolean {
    const current = this.link;
    if (!current) return false;
    let next: SessionLink = { id: current.id, relay: null };
    if (relay !== null) {
      const parsed = parseSession(`#/?session=${current.id}&relay=${encodeURIComponent(relay)}`);
      if (!parsed?.relay) return false;
      next = parsed;
    }
    window.history.replaceState(null, '', withSession(window.location.hash, next));
    void this.join(next);
    return true;
  }

  private schedulePresence(): void {
    if (!this.client || this.presenceTimer !== null) return;
    const interval = this.leading ? GUIDE_PRESENCE_MS : PRESENCE_MS;
    const wait = Math.max(0, this.lastPresence + interval - performance.now());
    this.presenceTimer = window.setTimeout(() => {
      this.presenceTimer = null;
      this.sendPresence();
    }, wait);
  }

  private sendPresence(): void {
    const client = this.client;
    if (!client) return;
    const city = this.options.city();
    client.setCity(city?.key ?? '#/');
    const { camera, controls } = this.options.scene.stage;
    const selected = city ? this.options.selected() : null;
    client.setPresence({
      camera: { position: round(camera.position), target: round(controls.target) },
      selected: selected !== null && selected.length <= PATH_LIMIT ? selected : null,
      district: city ? districtAt(city.instance, controls.target) : null,
      leading: this.leading,
    });
    this.lastPresence = performance.now();
  }

  private stateChanged(state: SessionState): void {
    const city = this.options.city();
    const leaders = new Set<string>();
    for (const peer of state.peers.values()) {
      if (!peer.leading) continue;
      leaders.add(peer.id);
      // Someone just started guiding here: follow along unless busy guiding or following.
      if (
        !this.leaders.has(peer.id) &&
        !this.leading &&
        this.following === null &&
        peer.city === city?.key
      ) {
        this.follow(peer.id, true);
        this.panel?.say(t('session.guideStarted', { name: peer.name }));
      }
    }
    this.leaders = leaders;
    if (this.following !== null) {
      const followed = state.peers.get(this.following);
      if (!followed) {
        this.panel?.say(t('session.followLost', { name: this.followedName }));
        this.stopFollowing();
      } else if (this.followingGuide && !followed.leading) {
        this.panel?.say(t('session.guideStopped', { name: followed.name }));
        this.stopFollowing();
      } else {
        this.followedName = followed.name;
        this.options.scene.stage.requestRender();
      }
    }
    this.updateMarkers();
    this.queueRender();
  }

  private follow(peer: string, guide: boolean): void {
    const known = this.client?.snapshot.peers.get(peer);
    if (!known) return;
    this.following = peer;
    this.followedName = known.name;
    this.followingGuide = guide;
    this.leading = false;
    this.options.scene.stage.stopInertia();
    this.options.scene.stage.requestRender();
    this.queueRender();
  }

  /** Glide the camera towards the followed explorer's (jump with reduced motion). */
  private followStep(delta: number): boolean {
    const client = this.client;
    const id = this.following;
    if (!client || id === null) return false;
    const peer = client.snapshot.peers.get(id);
    const city = this.options.city();
    if (!peer?.camera || peer.city !== city?.key) return false;
    const { scene } = this.options;
    if (scene.rig.isFlying) return false;
    const { camera, controls } = scene.stage;
    const { position, target } = peer.camera;
    this.goalPosition.set(position.x, position.y, position.z);
    this.goalTarget.set(target.x, target.y, target.z);
    const gap =
      camera.position.distanceToSquared(this.goalPosition) +
      controls.target.distanceToSquared(this.goalTarget);
    if (gap < 1e-4) return false;
    const ease = reducedMotion() ? 1 : 1 - Math.exp(-delta * 4);
    camera.position.lerp(this.goalPosition, ease);
    controls.target.lerp(this.goalTarget, ease);
    return true;
  }

  /** Open the city another explorer is in, then follow them there. */
  private goTo(peerId: string): void {
    const peer = this.client?.snapshot.peers.get(peerId);
    if (!peer?.city) return;
    this.visit(peer.city, { kind: 'follow', peer: peerId });
  }

  private visit(city: string, arrival: Arrival): void {
    const route = visitableRoute(city);
    const link = this.link;
    if (!route || !link) return;
    this.arrival = arrival;
    window.location.hash = withSession(formatRoute(route), link);
  }

  /** Things asked for in another city happen once it stands. */
  private arrive(): void {
    const arrival = this.arrival;
    const city = this.options.city();
    if (!arrival || !city) return;
    const wanted =
      arrival.kind === 'follow'
        ? this.client?.snapshot.peers.get(arrival.peer)?.city
        : arrival.kind === 'view'
          ? arrival.bookmark.city
          : null;
    if (wanted !== null && wanted !== undefined && baseCity(wanted) !== baseCity(city.key)) return;
    this.arrival = null;
    if (arrival.kind === 'follow') this.follow(arrival.peer, false);
    else if (arrival.kind === 'view') this.flyTo(arrival.bookmark);
    else this.options.showFile(arrival.path);
  }

  private saveView(): void {
    const client = this.client;
    const city = this.options.city();
    if (!client || !city) return;
    const { camera, controls } = this.options.scene.stage;
    const selected = this.options.selected();
    const district = districtAt(city.instance, controls.target);
    const name =
      selected !== null
        ? fileName(selected)
        : district
          ? `${district}/`
          : t('session.viewName', { number: client.snapshot.bookmarks.length + 1 });
    client.addBookmark(
      name,
      { position: round(camera.position), target: round(controls.target) },
      selected !== null && selected.length <= PATH_LIMIT ? selected : null,
    );
    this.panel?.say(t('session.viewSaved', { name }));
  }

  private flyTo(bookmark: Bookmark): void {
    const city = this.options.city();
    if (!city || baseCity(city.key) !== baseCity(bookmark.city)) {
      this.visit(bookmark.city, { kind: 'view', bookmark });
      return;
    }
    this.stopFollowing();
    const { position, target } = bookmark.camera;
    this.options.scene.rig.goTo(
      new Vector3(position.x, position.y, position.z),
      new Vector3(target.x, target.y, target.z),
    );
  }

  private showFile(path: string): void {
    const note = this.client?.snapshot.annotations.find((item) => item.path === path);
    const city = this.options.city();
    if (note && (!city || baseCity(city.key) !== baseCity(note.city))) {
      this.visit(note.city, { kind: 'file', path });
      return;
    }
    this.stopFollowing();
    this.options.showFile(path);
  }

  private updateMarkers(): void {
    const client = this.client;
    const city = this.options.city();
    if (!client || !city) {
      this.options.scene.setPeerMarkers([]);
      return;
    }
    const markers: PeerMarker[] = [];
    for (const peer of client.snapshot.peers.values()) {
      if (peer.city !== city.key || !peer.camera) continue;
      const roof =
        peer.selected !== null && city.instance ? roofOf(city.instance, peer.selected) : null;
      const spot = roof ?? peer.camera.target;
      markers.push({
        id: peer.id,
        name: peer.name,
        color: peer.color,
        detail:
          peer.selected !== null
            ? fileName(peer.selected)
            : peer.district
              ? `${peer.district}/`
              : null,
        x: spot.x,
        y: spot.y,
        z: spot.z,
      });
    }
    this.options.scene.setPeerMarkers(markers);
  }

  /** Coalesce bursts of presence into one redraw (works in background tabs too). */
  private queueRender(): void {
    if (this.renderTimer !== null) return;
    this.renderTimer = window.setTimeout(() => {
      this.renderTimer = null;
      this.render();
    }, 40);
  }

  private render(): void {
    const { client, panel, link } = this;
    if (!client || !panel || !link) return;
    const city = this.options.city();
    panel.update({
      kind: client.kind,
      relay: link.relay,
      status: this.status,
      self: client.self,
      leading: this.leading,
      following: this.following,
      city: city?.key ?? null,
      selected: city ? this.options.selected() : null,
      state: client.snapshot,
      describeCity,
      canVisit: (key) => visitableRoute(key) !== null,
      isHere: (key) => city !== null && baseCity(key) === baseCity(city.key),
    });
    const followed =
      this.following === null ? undefined : client.snapshot.peers.get(this.following);
    this.banner.hidden = !followed;
    if (followed) {
      this.banner.style.setProperty('--peer', followed.color);
      this.bannerText.textContent = t('session.followBanner', { name: followed.name });
    }
  }
}
