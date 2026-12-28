// The pieces on the board: tokens, dice, buildings and the calendar. Every change comes in as a BoardEvent (view.ts):
// `play` animates it, `sync` sets a whole view at once. Tokens and buildings are placed with layout.ts.
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  DataTexture,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Path,
  Quaternion,
  Shape,
  ShapeGeometry,
  Vector3,
} from 'three';
import type { Group as CityGroup, Space } from '../rules/game-data.ts';
import { KIND_BY_LEVEL, buildingGeometry, type BuildKind } from './buildings.ts';
import { CALENDAR_SIZE, CALENDAR_SPOT, DICE_SPOTS, decorGeometry, LAND_LEVEL } from './centre.ts';
import { buildingAnchor, cellRect, cornerPropCentre, nameDirection, ownerMarkCentre, TILE_TOP, tokenSlot, tokenYaw, type Point } from './layout.ts';
import { easeInOut, easeOutBack, type Motion } from './motion.ts';
import { TUBE_PASTELS } from './palette.ts';
import { dieGeometry, restingOrientation, SEAT_COLOURS, TOKEN_KINDS, tokenGeometry, type TokenKind } from './pieces.ts';
import type { BoardEvent, BoardView } from './view.ts';

const HOP_MS = 200;
const HOP_HEIGHT = 0.2;
const TUMBLE_MS = 900;
const POP_MS = 360;
const SINK_MS = 280;
const TOKEN_Y = TILE_TOP;
const DIE_Y = TILE_TOP;
const SHADOW_Y = TILE_TOP + 0.006;
const SHADOW_OPACITY = 0.3;
const TOKEN_SHADOW_RADIUS = 0.22;
const DIE_SHADOW_RADIUS = 0.2;
const BUILDING_SHADOW_RADIUS = 0.2;
const CORNER_SHADOW_RADIUS = 0.34;
const SHADOW_TEXELS = 32;
const SEATS = 4;
const DICE = 2;
const SPACE_COUNT = 36;
const OWNER_SIZE = 0.16;
const OWNER_HEIGHT = 0.03;
/** A mortgaged space's mark is flattened and greyed, so the two states read apart (colour is not the only carrier). */
const MORTGAGED_SCALE_Y = 0.45;
const MORTGAGED_GREY = '#8C8478';
const LANDED_INNER = 0.4;
const LANDED_OUTER = 0.46;
const LANDED_LIFT = 0.006;
const PROPERTY_KINDS: readonly Space['kind'][] = ['street', 'station', 'market'];

export interface TableDeps {
  readonly motion: Motion;
  /** Asks for a frame: the table calls this whenever it changes something on screen. */
  readonly request: () => void;
  /** The calendar's face: its material, and a repaint when the round changes. */
  readonly calendar: { readonly material: Material; paint(round: number, tet: boolean): void };
  /** Turns the Tết scene on or off with the round (tet.ts). */
  readonly tet: (on: boolean) => void;
  readonly spaces: readonly Space[];
  readonly groups: readonly CityGroup[];
}

/** Scratch objects, reused so a frame does not allocate. */
const scratchPosition = new Vector3();
const scratchQuaternion = new Quaternion();
const scratchScale = new Vector3();
const scratchMatrix = new Matrix4();
const UP = new Vector3(0, 1, 0);

export class Table {
  /** Everything on the table; add it to the scene once. */
  readonly group = new Group();

  private readonly deps: TableDeps;
  private readonly pieces: Material;
  private readonly tokens: Mesh[] = [];
  private readonly tokenSpace: (number | null)[] = [null, null, null, null];
  private readonly dice: Mesh[] = [];
  private diceShown: number[] | null = null;
  private readonly shadows: InstancedMesh;
  private readonly cornerIndices: readonly number[];
  private readonly streetCount: number;
  private readonly buildings: Record<BuildKind, InstancedMesh>;
  /** The slot in each building mesh for each street, and the street's current build level and scale. */
  private readonly slotOf = new Map<number, number>();
  private readonly levels: number[] = new Array<number>(SPACE_COUNT).fill(0);
  private readonly calendar: Mesh;
  private round = 1;
  private tet = false;
  /** One owner mark per space that can be owned, in board order; drawn in the owner's colour. */
  private readonly marks: InstancedMesh;
  private readonly markSlot = new Map<number, number>();
  private readonly ownerOf: (number | null)[] = new Array<number | null>(SPACE_COUNT).fill(null);
  private readonly mortgagedOf: boolean[] = new Array<boolean>(SPACE_COUNT).fill(false);
  /** The frame around the space the last move ended on, in the colour of the piece that moved there. */
  private readonly landedFrame: Mesh;
  private landed: { readonly space: number; readonly seat: number } | null = null;

  constructor(deps: TableDeps) {
    this.deps = deps;
    this.pieces = new MeshLambertMaterial({ vertexColors: true });

    this.group.add(new Mesh(decorGeometry(deps.spaces), this.pieces));

    TOKEN_KINDS.forEach((kind) => {
      const mesh = new Mesh(tokenGeometry(kind), this.pieces);
      mesh.visible = false;
      this.tokens.push(mesh);
      this.group.add(mesh);
    });

    for (let i = 0; i < DICE; i++) {
      const mesh = new Mesh(dieGeometry(), this.pieces);
      const spot = DICE_SPOTS[i]!;
      mesh.position.set(spot.x, DIE_Y, spot.z);
      this.dice.push(mesh);
      this.group.add(mesh);
    }

    // One soft shadow blob per token, die, building and corner prop, in one draw call, instead of real-time shadows.
    // Order in the instance list: the seats, the dice, the streets (in board order), then the corners.
    const streets = deps.spaces.flatMap((space, index) => (space.kind === 'street' ? [index] : []));
    const corners = deps.spaces.flatMap((space, index) => (space.kind === 'corner' ? [index] : []));
    const blob = new CircleGeometry(1, 20);
    blob.rotateX(-Math.PI / 2);
    this.shadows = new InstancedMesh(
      blob,
      new MeshBasicMaterial({ color: 0x000000, map: softBlob(), transparent: true, opacity: SHADOW_OPACITY, depthWrite: false }),
      SEATS + DICE + streets.length + corners.length,
    );
    this.shadows.frustumCulled = false;
    for (let i = 0; i < this.shadows.count; i++) this.shadows.setMatrixAt(i, new Matrix4().makeScale(0, 0, 0));
    this.group.add(this.shadows);
    this.cornerIndices = corners;
    this.streetCount = streets.length;

    streets.forEach((space, slot) => {
      this.slotOf.set(space, slot);
    });
    this.buildings = {
      quan: this.buildingMesh('quan', streets.length),
      'tube-2': this.buildingMesh('tube-2', streets.length),
      'tube-4': this.buildingMesh('tube-4', streets.length),
      hotel: this.buildingMesh('hotel', streets.length),
    };
    // Instance colours: a quán's parasol takes its city colour; a tube house takes a pastel chosen by its space.
    streets.forEach((space, slot) => {
      const street = deps.spaces[space];
      if (street?.kind !== 'street') return;
      const city = deps.groups.find((group) => group.id === street.group);
      if (!city) throw new Error(`street ${street.name} names an unknown group`);
      this.buildings.quan.setColorAt(slot, new Color(city.colour));
      const pastel = new Color(TUBE_PASTELS[space % TUBE_PASTELS.length]!);
      this.buildings['tube-2'].setColorAt(slot, pastel);
      this.buildings['tube-4'].setColorAt(slot, pastel);
    });

    const properties = deps.spaces.flatMap((space, index) => (PROPERTY_KINDS.includes(space.kind) ? [index] : []));
    properties.forEach((space, slot) => this.markSlot.set(space, slot));
    this.marks = new InstancedMesh(
      new BoxGeometry(OWNER_SIZE, OWNER_HEIGHT, OWNER_SIZE),
      new MeshLambertMaterial(),
      Math.max(1, properties.length),
    );
    this.marks.frustumCulled = false;
    for (let slot = 0; slot < this.marks.count; slot++) this.marks.setMatrixAt(slot, new Matrix4().makeScale(0, 0, 0));
    this.group.add(this.marks);
    this.landedFrame = new Mesh(squareFrame(LANDED_INNER, LANDED_OUTER), new MeshBasicMaterial({ color: 0x22304a }));
    this.landedFrame.rotation.x = -Math.PI / 2;
    this.landedFrame.visible = false;
    this.group.add(this.landedFrame);

    this.calendar = new Mesh(new BoxGeometry(CALENDAR_SIZE.width, 0.03, CALENDAR_SIZE.depth), deps.calendar.material);
    this.calendar.position.set(CALENDAR_SPOT.x, LAND_LEVEL + 0.015, CALENDAR_SPOT.z);
    this.group.add(this.calendar);
    deps.calendar.paint(this.round, this.tet);
    this.group.add(...Object.values(this.buildings));
    this.cornerIndices.forEach((index, order) => {
      this.writeShadowAt(SEATS + DICE + this.streetCount + order, cornerPropCentre(index), CORNER_SHADOW_RADIUS, 1);
    });
  }

  /** The table's current state, in the same form the rules give it. Used by the tests and by the demo. */
  snapshot(): BoardView {
    return {
      tokens: [...this.tokenSpace],
      levels: [...this.levels],
      dice: this.diceShown ? [...this.diceShown] : null,
      round: this.round,
      tet: this.tet,
      owners: [...this.ownerOf],
      mortgaged: [...this.mortgagedOf],
      landed: this.landed ? { ...this.landed } : null,
    };
  }

  /**
   * Sets the token shape of each seat, in seat order. The player's choice of token; the seat's ring colour stays with
   * the seat. Only the first four kinds are used, one per seat.
   */
  setTokenKinds(kinds: readonly TokenKind[]): void {
    kinds.slice(0, SEATS).forEach((kind, seat) => {
      const token = this.tokens[seat];
      if (!token) return;
      token.geometry.dispose();
      token.geometry = tokenGeometry(kind, seat);
    });
    this.deps.request();
  }

  /** Sets the whole table to a view at once, without animation. A seat the view does not list has no token. */
  sync(view: BoardView): void {
    for (let seat = 0; seat < SEATS; seat++) {
      this.placeToken(seat, view.tokens[seat] ?? null);
    }
    view.levels.forEach((level, space) => {
      if (this.slotOf.has(space)) this.setLevelNow(space, level);
    });
    view.owners.forEach((owner, space) => {
      if (this.markSlot.has(space)) this.setOwnerNow(space, owner, view.mortgaged[space] ?? false);
    });
    this.setLandedNow(view.landed);
    this.diceShown = view.dice ? [...view.dice] : null;
    this.showDiceAtRest(this.diceShown ?? [1, 1]);
    this.round = view.round;
    this.tet = view.tet;
    this.deps.calendar.paint(this.round, this.tet);
    this.deps.tet(this.tet);
    this.deps.request();
  }

  /** Draws the calendar again, in the current language. */
  repaint(): void {
    this.deps.calendar.paint(this.round, this.tet);
    this.deps.request();
  }

  /** Plays one event: the piece it names moves or changes, and the returned promise resolves when that is done. */
  play(event: BoardEvent): Promise<void> {
    switch (event.kind) {
      case 'roll':
        this.diceShown = [...event.dice];
        this.setLandedNow(null);
        return this.tumble(event.dice);
      case 'move': {
        const last = event.path[event.path.length - 1];
        return this.walk(event.seat, event.path).then(() => {
          if (last !== undefined) this.setLandedNow({ space: last, seat: event.seat });
        });
      }
      case 'build':
        return this.changeLevel(event.space, event.level);
      case 'owner':
        this.setOwnerNow(event.space, event.owner, event.mortgaged);
        return Promise.resolve();
      case 'out':
        return this.leave(event.seat);
      case 'round':
        this.round = event.round;
        this.tet = event.tet;
        this.deps.calendar.paint(this.round, this.tet);
        this.deps.tet(this.tet);
        this.deps.request();
        return Promise.resolve();
      case 'end':
        return Promise.resolve();
    }
  }

  /** Sets every street to one build level at once, without animation. Used for the budget measurement and for screenshots. */
  fillStreets(level: number): void {
    for (const space of this.slotOf.keys()) this.setLevelNow(space, level);
    this.deps.request();
  }

  /** Shows who owns a space (and whether it is mortgaged): a square in the owner's colour, or none when no one owns it. */
  private setOwnerNow(space: number, owner: number | null, mortgaged: boolean): void {
    this.ownerOf[space] = owner;
    this.mortgagedOf[space] = mortgaged;
    const slot = this.markSlot.get(space);
    if (slot === undefined) return;
    if (owner === null) {
      this.marks.setMatrixAt(slot, scratchMatrix.makeScale(0, 0, 0));
    } else {
      const at = ownerMarkCentre(space);
      scratchPosition.set(at.x, TILE_TOP + OWNER_HEIGHT / 2, at.z);
      scratchQuaternion.identity();
      scratchScale.set(1, mortgaged ? MORTGAGED_SCALE_Y : 1, 1);
      this.marks.setMatrixAt(slot, scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale));
      this.marks.setColorAt(slot, new Color(mortgaged ? MORTGAGED_GREY : (SEAT_COLOURS[owner] ?? '#22304A')));
    }
    this.marks.instanceMatrix.needsUpdate = true;
    if (this.marks.instanceColor) this.marks.instanceColor.needsUpdate = true;
    this.deps.request();
  }

  /** Puts the frame on the space the last move ended on, in that piece's colour; hides it for null. */
  private setLandedNow(landed: { readonly space: number; readonly seat: number } | null): void {
    this.landed = landed;
    if (!landed) {
      this.landedFrame.visible = false;
    } else {
      const centre = cellRect(landed.space);
      this.landedFrame.position.set((centre.x0 + centre.x1) / 2, TILE_TOP + LANDED_LIFT, (centre.z0 + centre.z1) / 2);
      (this.landedFrame.material as MeshBasicMaterial).color.set(SEAT_COLOURS[landed.seat] ?? '#22304A');
      this.landedFrame.visible = true;
    }
    this.deps.request();
  }

  private buildingMesh(kind: BuildKind, capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(buildingGeometry(kind), this.pieces, capacity);
    for (let slot = 0; slot < capacity; slot++) mesh.setMatrixAt(slot, new Matrix4().makeScale(0, 0, 0));
    return mesh;
  }

  private placeToken(seat: number, space: number | null): void {
    const token = this.tokens[seat]!;
    this.tokenSpace[seat] = space;
    token.visible = space !== null;
    if (space !== null) {
      const at = tokenSlot(space, seat);
      token.position.set(at.x, TOKEN_Y, at.z);
      token.rotation.y = tokenYaw(space);
    }
    this.writeShadow(seat, space === null ? null : tokenSlot(space, seat), TOKEN_SHADOW_RADIUS, 1);
  }

  private walk(seat: number, path: readonly number[]): Promise<void> {
    const first = path[0];
    if (this.tokenSpace[seat] === null && first !== undefined) this.placeToken(seat, first);
    return path.reduce<Promise<void>>(
      (before, space) =>
        before.then(() => {
          const token = this.tokens[seat]!;
          const from = { x: token.position.x, z: token.position.z };
          const to = tokenSlot(space, seat);
          token.visible = true;
          token.rotation.y = tokenYaw(space);
          this.tokenSpace[seat] = space;
          return this.deps.motion.play(HOP_MS, (progress) => {
            const t = easeInOut(progress);
            const hop = 4 * progress * (1 - progress);
            this.placeTokenAt(seat, lerp(from, to, t), hop * HOP_HEIGHT);
          });
        }),
      Promise.resolve(),
    );
  }

  private placeTokenAt(seat: number, at: Point, lift: number): void {
    const token = this.tokens[seat]!;
    token.position.set(at.x, TOKEN_Y + lift, at.z);
    this.writeShadow(seat, at, TOKEN_SHADOW_RADIUS, 1);
    this.deps.request();
  }

  private leave(seat: number): Promise<void> {
    const token = this.tokens[seat]!;
    const space = this.tokenSpace[seat] ?? null;
    this.tokenSpace[seat] = null;
    const at = space === null ? null : tokenSlot(space, seat);
    return this.deps.motion.play(SINK_MS, (progress) => {
      const scale = 1 - easeInOut(progress);
      token.scale.setScalar(Math.max(scale, 0.0001));
      if (at) this.writeShadow(seat, at, TOKEN_SHADOW_RADIUS, scale);
      if (progress >= 1) {
        token.visible = false;
        token.scale.setScalar(1);
        this.writeShadow(seat, null, TOKEN_SHADOW_RADIUS, 1);
      }
      this.deps.request();
    });
  }

  private tumble(dice: readonly number[]): Promise<void> {
    const yaws = dice.map(() => Math.random() * Math.PI * 2);
    const spins = dice.map(() => new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize());
    const starts = dice.map(() => Math.random() * 6 * Math.PI + 4 * Math.PI);
    return this.deps.motion.play(TUMBLE_MS, (progress) => {
      const settle = easeInOut(progress);
      dice.forEach((value, i) => {
        const mesh = this.dice[i];
        const spot = DICE_SPOTS[i];
        if (!mesh || !spot) return;
        const spin = scratchQuaternion.setFromAxisAngle(spins[i]!, starts[i]! * (1 - settle));
        mesh.quaternion.copy(restingOrientation(value, yaws[i]!)).multiply(spin);
        mesh.position.set(spot.x, DIE_Y + Math.sin(Math.PI * progress) * 0.25 * (1 - progress), spot.z);
        this.writeShadow(SEATS + i, spot, DIE_SHADOW_RADIUS, 1);
      });
      this.deps.request();
    });
  }

  private showDiceAtRest(values: readonly number[]): void {
    values.forEach((value, i) => {
      const mesh = this.dice[i];
      const spot = DICE_SPOTS[i];
      if (!mesh || !spot) return;
      mesh.quaternion.copy(restingOrientation(value));
      mesh.position.set(spot.x, DIE_Y, spot.z);
      this.writeShadow(SEATS + i, spot, DIE_SHADOW_RADIUS, 1);
    });
  }

  private changeLevel(space: number, level: number): Promise<void> {
    const before = this.levels[space] ?? 0;
    const kind = KIND_BY_LEVEL[level];
    if (before === level) return Promise.resolve();
    if (!kind || !this.slotOf.has(space)) {
      this.setLevelNow(space, level, 0);
      return Promise.resolve();
    }
    // A new building pops up with a small bounce, starting from nothing; any old one is hidden at once.
    this.setLevelNow(space, level, 0);
    return this.deps.motion.play(POP_MS, (progress) => {
      this.writeBuilding(space, kind, easeOutBack(progress));
      this.deps.request();
    });
  }

  /** Sets a street's level, hiding the building it had and showing the one for `level` at `scale` (1 is full size). */
  private setLevelNow(space: number, level: number, scale = 1): void {
    if (!this.slotOf.has(space)) return;
    const previous = KIND_BY_LEVEL[this.levels[space] ?? 0];
    this.levels[space] = level;
    const kind = KIND_BY_LEVEL[level];
    if (previous && previous !== kind) this.writeBuilding(space, previous, 0);
    if (kind) this.writeBuilding(space, kind, scale);
    this.deps.request();
  }

  /** Writes one street's building into its kind's instance matrix, at a scale (0 hides it). */
  private writeBuilding(space: number, kind: BuildKind, scale: number): void {
    const slot = this.slotOf.get(space);
    if (slot === undefined) return;
    const anchor = buildingAnchor(space);
    // The front (+z of the building) faces the side the name is on, so the facade reads from the camera.
    const facing = nameDirection(space);
    scratchPosition.set(anchor.x, DIE_Y, anchor.z);
    scratchQuaternion.setFromAxisAngle(UP, Math.atan2(facing.x, facing.z));
    scratchScale.setScalar(scale);
    scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
    const mesh = this.buildings[kind];
    mesh.setMatrixAt(slot, scratchMatrix);
    mesh.instanceMatrix.needsUpdate = true;
    const blob = this.buildingShadowSlot(space);
    if (blob !== undefined) this.writeShadowAt(blob, anchor, BUILDING_SHADOW_RADIUS, scale);
  }

  private writeShadow(index: number, at: Point | null, radius: number, scale: number): void {
    this.writeShadowAt(index, at, radius, scale);
  }

  /** Writes one blob's instance matrix: at a point on the table, at a radius and a scale (0 hides it). */
  private writeShadowAt(index: number, at: Point | null, radius: number, scale: number): void {
    if (!at || scale === 0) {
      this.shadows.setMatrixAt(index, scratchMatrix.makeScale(0, 0, 0));
    } else {
      scratchPosition.set(at.x, SHADOW_Y, at.z);
      scratchQuaternion.identity();
      scratchScale.setScalar(radius * scale);
      this.shadows.setMatrixAt(index, scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale));
    }
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  /** The blob of a street's building: after the seats and the dice, one per street in board order. */
  private buildingShadowSlot(space: number): number | undefined {
    const slot = this.slotOf.get(space);
    return slot === undefined ? undefined : SEATS + DICE + slot;
  }
}

/** A square ring, flat on the table: the outer and inner half-widths, in world units. */
function squareFrame(inner: number, outer: number): ShapeGeometry {
  const shape = new Shape();
  shape.moveTo(-outer, -outer);
  shape.lineTo(outer, -outer);
  shape.lineTo(outer, outer);
  shape.lineTo(-outer, outer);
  shape.lineTo(-outer, -outer);
  const hole = new Path();
  hole.moveTo(-inner, -inner);
  hole.lineTo(-inner, inner);
  hole.lineTo(inner, inner);
  hole.lineTo(inner, -inner);
  hole.lineTo(-inner, -inner);
  shape.holes.push(hole);
  return new ShapeGeometry(shape);
}

function lerp(from: Point, to: Point, t: number): Point {
  return { x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t };
}

/**
 * A soft round shadow: black, fading from the middle to nothing at the edge. Built in code, so it needs no image and
 * runs in Node as well as in the browser.
 */
function softBlob(): DataTexture {
  const data = new Uint8Array(SHADOW_TEXELS * SHADOW_TEXELS * 4);
  for (let y = 0; y < SHADOW_TEXELS; y++) {
    for (let x = 0; x < SHADOW_TEXELS; x++) {
      const dx = ((x + 0.5) / SHADOW_TEXELS) * 2 - 1;
      const dy = ((y + 0.5) / SHADOW_TEXELS) * 2 - 1;
      const reach = Math.min(1, Math.hypot(dx, dy));
      const alpha = Math.pow(1 - reach, 1.6);
      data[(y * SHADOW_TEXELS + x) * 4 + 3] = Math.round(255 * alpha);
    }
  }
  const texture = new DataTexture(data, SHADOW_TEXELS, SHADOW_TEXELS);
  texture.needsUpdate = true;
  return texture;
}
