import {
  Box3, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group,
  IcosahedronGeometry, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Shape,
  SphereGeometry, SRGBColorSpace, type Material, type Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Obstacle, Point, Rectangle, Scenario, Theme } from '../scenario-types'

export interface Palette {
  surround: string
  ground: string
  shoulder: string
  plinth: string
  trim: string
  roof: string
  plants: string
  light: string
  sky: string
  sun: number
}

export const palettes: Record<Theme, Palette> = {
  coast: { surround: '#17303e', ground: '#344f59', shoulder: '#b9aa91', plinth: '#243c46', trim: '#648581', roof: '#455e64', plants: '#546b53', light: '#fff0d3', sky: '#d6e8f1', sun: 2.55 },
  market: { surround: '#222e36', ground: '#394e57', shoulder: '#c3aa8b', plinth: '#344047', trim: '#a08064', roof: '#815b4c', plants: '#627456', light: '#ffe4b7', sky: '#d3e1e8', sun: 2.65 },
  city: { surround: '#192c37', ground: '#2f4552', shoulder: '#b7b3a7', plinth: '#2b3e49', trim: '#6a8486', roof: '#40525d', plants: '#596f57', light: '#ffe9d1', sky: '#cfdfec', sun: 2.55 },
  garden: { surround: '#1d332f', ground: '#3c5152', shoulder: '#b9ae92', plinth: '#34463b', trim: '#718168', roof: '#5c6958', plants: '#626f4f', light: '#ffedcb', sky: '#dce9d8', sun: 2.6 },
  industry: { surround: '#192e39', ground: '#354d58', shoulder: '#abaea7', plinth: '#283f48', trim: '#6a8983', roof: '#4e6870', plants: '#59694e', light: '#ffe8c9', sky: '#d4e6ee', sun: 2.45 },
  night: { surround: '#192638', ground: '#293b52', shoulder: '#848999', plinth: '#333c52', trim: '#817c90', roof: '#474e65', plants: '#4b6260', light: '#ffcb8c', sky: '#b6cafa', sun: 2.05 },
  alpine: { surround: '#253b3e', ground: '#354d54', shoulder: '#b8b8aa', plinth: '#30464a', trim: '#768a80', roof: '#596263', plants: '#516f53', light: '#fff0d8', sky: '#dceaf5', sun: 2.52 },
  garage: { surround: '#1a2e38', ground: '#405764', shoulder: '#a9b2b5', plinth: '#2e4552', trim: '#62858d', roof: '#58737c', plants: '#586d5f', light: '#e8effa', sky: '#d3e3f4', sun: 2.35 },
}

export const cameraOffset = { x: 0.29, y: 0.87, z: -0.40 }
export const sunOffset = { x: -15, y: 20, z: -11 }

type Landmark = 'street' | 'shop' | 'glasshouse' | 'lodge' | 'observatory' | 'stands' | 'civic' | 'shed' | 'deck' | 'studio'

const landmarks: [RegExp, Landmark][] = [
  [/observatory/, 'observatory'],
  [/stadium|stands/, 'stands'],
  [/greenhouse|nursery/, 'glasshouse'],
  [/winter lodge|cliff hotel|mountain utility/, 'lodge'],
  [/museum|library|clinic|center|civic|hall/, 'civic'],
  [/row houses|courtyard|promenade|square/, 'street'],
  [/station garage|parking deck|level b2|training pad/, 'deck'],
  [/film|cinema|theater|arcade|rehearsal|backstage/, 'studio'],
  [/cold store|printworks|depot|shed|dispatch|warehouse|storage|logistics|freight/, 'shed'],
  [/bakery|market|stand|café|bookshop|flower/, 'shop'],
]

const themeLandmarks: Record<Theme, Landmark> = {
  coast: 'shed', market: 'shop', city: 'street', garden: 'glasshouse',
  industry: 'shed', night: 'studio', alpine: 'lodge', garage: 'deck',
}

const solidBox = new BoxGeometry(1, 1, 1)
const postCylinder = new CylinderGeometry(0.5, 0.5, 1, 10)
const capCylinder = new CylinderGeometry(0.5, 0.5, 1, 10)
const coneGeometry = new CylinderGeometry(0.06, 0.5, 1, 12)
const dome = new SphereGeometry(1, 24, 7, 0, Math.PI * 2, 0, Math.PI / 2)
const shrub = new IcosahedronGeometry(1, 1)
const signGeometry = new PlaneGeometry(1, 1)
const roofProfile = new Shape()
roofProfile.moveTo(-0.5, 0)
roofProfile.lineTo(0, 1)
roofProfile.lineTo(0.5, 0)
roofProfile.closePath()
const roofGeometry = new ExtrudeGeometry(roofProfile, { depth: 1, bevelEnabled: false })
roofGeometry.translate(0, 0, -0.5)

function sculptSnow(sections: readonly [number, number, number, number][]): BufferGeometry {
  const profile = [[-0.5, 0], [-0.33, 0.56], [-0.06, 1], [0.23, 0.73], [0.5, 0]]
  const positions: number[] = []
  const indices: number[] = []
  for (const [z, width, height, center] of sections) {
    for (const [x, y] of profile) positions.push(center + x * width, y * height, z)
  }
  for (let section = 0; section < sections.length - 1; section++) {
    for (let column = 0; column < profile.length - 1; column++) {
      const a = section * profile.length + column
      const b = a + profile.length
      indices.push(a, b, a + 1, a + 1, b, b + 1)
    }
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(positions, 3))
  mesh.setIndex(indices)
  mesh.computeVertexNormals()
  return mesh
}

// The shoulder banks taper at both ends. The roof deposits have a longer edge against the wind.
const snowBankGeometry = sculptSnow([
  [-0.50, 0.06, 0.08, 0.05], [-0.39, 0.62, 0.44, 0.10], [-0.18, 0.94, 0.91, -0.04],
  [0.04, 1.00, 1.00, -0.02], [0.25, 0.82, 0.67, 0.06], [0.41, 0.52, 0.28, 0.12], [0.50, 0.08, 0.07, 0.11],
])
const snowPatchGeometry = sculptSnow([
  [-0.50, 0.25, 0.09, -0.30], [-0.39, 0.60, 0.55, -0.17], [-0.20, 0.91, 0.85, -0.02],
  [0.03, 0.79, 1.00, -0.06], [0.24, 0.94, 0.62, 0.02], [0.42, 0.71, 0.35, -0.10], [0.50, 0.34, 0.08, -0.21],
])

export function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 4_294_967_296
  }
}

export function inZone(zone: Rectangle): Group {
  const group = new Group()
  group.position.set(zone.x, 0, zone.z)
  group.rotation.y = zone.yaw ?? 0
  return group
}

type GroundFinish = 'asphalt' | 'concrete' | 'rain' | 'wash' | 'waterfront'

function groundFinish(place: string): GroundFinish {
  if (/\brain\b/i.test(place)) return 'rain'
  if (/\bwash lane\b/i.test(place)) return 'wash'
  if (/\bgarage\b|^parking deck\b|^level b2$|^driver training pad$/i.test(place)) return 'concrete'
  return /canal|marina/i.test(place) ? 'waterfront' : 'asphalt'
}

function gutterRows(length: number, side: number): number[] {
  return side < 0 ? [-length * 0.24, length * 0.30] : [-length * 0.32, length * 0.14]
}

function stageLocal(zone: Rectangle, bounds: Rectangle): Rectangle {
  const yaw = bounds.yaw ?? 0
  const dx = zone.x - bounds.x
  const dz = zone.z - bounds.z
  return {
    ...zone,
    x: dx * Math.cos(yaw) - dz * Math.sin(yaw),
    z: dx * Math.sin(yaw) + dz * Math.cos(yaw),
    yaw: (zone.yaw ?? 0) - yaw,
  }
}

interface Footprint {
  left: number
  right: number
  start: number
  end: number
}

const dressingClearance = 0.08

function keepPaintClear(context: CanvasRenderingContext2D, scenario: Scenario, margin: number): void {
  const { bounds } = scenario
  const protectedZones = scenario.phases.flatMap((phase) => phase.goals.flatMap((goal) => goal.kind === 'park'
    ? [goal.zone, ...(goal.trailerZone ? [goal.trailerZone] : []), ...(goal.keepClear ?? [])]
    : [goal.zone]))
  // Clip each mark independently so overlapping parking and entry areas stay clear.
  for (const mark of protectedZones) {
    const zone = stageLocal(mark, bounds)
    const yaw = zone.yaw ?? 0
    context.beginPath()
    context.rect(-bounds.width, -bounds.length, bounds.width * 2, bounds.length * 2)
    context.save()
    context.translate(zone.x, zone.z)
    context.rotate(-yaw)
    context.rect(-zone.width / 2 - margin, -zone.length / 2 - margin, zone.width + 2 * margin, zone.length + 2 * margin)
    context.restore()
    context.clip('evenodd')
  }
}

function paintControlJoints(context: CanvasRenderingContext2D, scenario: Scenario, random: () => number): void {
  const { width, length } = scenario.bounds
  const panelWidth = 4.6
  const panelLength = 5.1
  const firstX = -width / 2 + (width % panelWidth) / 2 - panelWidth
  const firstZ = -length / 2 + (length % panelLength) / 2 - panelLength
  const joints = new Path2D()
  for (let x = firstX; x < width / 2; x += panelWidth) {
    for (let z = firstZ; z < length / 2; z += panelLength) {
      context.fillStyle = random() < 0.5 ? '#bbc1b009' : '#31454c0a'
      context.fillRect(x, z, panelWidth, panelLength)
    }
    joints.moveTo(x, -length / 2)
    joints.lineTo(x, length / 2)
  }
  for (let z = firstZ; z < length / 2; z += panelLength) {
    joints.moveTo(-width / 2, z)
    joints.lineTo(width / 2, z)
  }
  context.save()
  keepPaintClear(context, scenario, 0.40)
  context.lineWidth = 0.088
  context.strokeStyle = '#a4ac9a35'
  context.stroke(joints)
  context.lineWidth = 0.045
  context.strokeStyle = '#172a337d'
  context.stroke(joints)
  context.restore()
}

function paintPuddle(context: CanvasRenderingContext2D, x: number, z: number, width: number, length: number, yaw: number, opacity: number): void {
  context.save()
  context.translate(x, z)
  context.rotate(-yaw)
  context.scale(width, length)
  context.globalAlpha = opacity
  const damp = context.createRadialGradient(0, 0, 0.12, 0, 0, 0.69)
  damp.addColorStop(0, '#142c3888')
  damp.addColorStop(1, '#142c3800')
  context.fillStyle = damp
  context.fillRect(-0.69, -0.69, 1.38, 1.38)
  const sheen = context.createLinearGradient(-0.50, 0.10, 0.46, -0.11)
  sheen.addColorStop(0, '#172d37b8')
  sheen.addColorStop(0.26, '#587788d4')
  sheen.addColorStop(0.57, '#6c8793c3')
  sheen.addColorStop(1, '#365260a8')
  context.fillStyle = sheen
  context.beginPath()
  context.moveTo(-0.10, -0.49)
  context.bezierCurveTo(0.30, -0.51, 0.50, -0.35, 0.42, -0.11)
  context.bezierCurveTo(0.38, 0.06, 0.54, 0.16, 0.19, 0.27)
  context.bezierCurveTo(0.04, 0.31, 0.21, 0.45, -0.17, 0.49)
  context.bezierCurveTo(-0.40, 0.48, -0.38, 0.31, -0.33, 0.16)
  context.bezierCurveTo(-0.27, -0.03, -0.62, -0.12, -0.43, -0.27)
  context.bezierCurveTo(-0.30, -0.35, -0.42, -0.43, -0.10, -0.49)
  context.fill()
  context.restore()
}

function paintRunoff(context: CanvasRenderingContext2D, scenario: Scenario, finish: 'rain' | 'wash', random: () => number): void {
  const { bounds } = scenario
  context.save()
  keepPaintClear(context, scenario, 0.48)
  for (const side of [-1, 1]) {
    for (const row of gutterRows(bounds.length, side)) {
      paintPuddle(context, side * (bounds.width / 2 - 0.86), row + (random() - 0.5),
        side * (1.06 + random() * 0.43), 2.75 + random() * 2.10, (random() - 0.5) * 0.16, 0.78)
    }
  }
  const gutter = scenario.obstacles.filter((obstacle) => finish === 'rain'
    ? obstacle.style === 'curb' && obstacle.length > 6
    : obstacle.style === 'barrier' || obstacle.style === 'wall')
  for (const edge of gutter) {
    const { x, z, width, length, yaw = 0 } = stageLocal(edge, bounds)
    const along = yaw + (width > length ? Math.PI / 2 : 0)
    const cross = Math.min(width, length) / 2 + (finish === 'rain' ? 0.39 : 0.63)
    const span = Math.max(width, length)
    const side = Math.sign(z * Math.sin(along) - x * Math.cos(along)) || 1
    const positions = finish === 'rain' ? [-0.31, -0.17, 0.16, 0.35] : [-0.34, 0.15]
    for (const [index, position] of positions.entries()) {
      const offset = span * position + (random() - 0.5) * 1.1
      const puddleWidth = (finish === 'rain' ? 0.66 : 0.84) + random() * 0.52
      paintPuddle(context, x + Math.sin(along) * offset + Math.cos(along) * cross * side,
        z + Math.cos(along) * offset - Math.sin(along) * cross * side,
        puddleWidth * (index % 2 ? -1 : 1), 1.30 + random() * 2.70,
        along + (random() - 0.5) * 0.26, 0.56 + random() * 0.26)
    }
  }
  context.restore()
}

function groundGrain(color: string, scenario: Scenario, width: number, length: number, finish: GroundFinish): CanvasTexture {
  const canvas = document.createElement('canvas')
  const size = 512
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  const base = new Color(color)
  if (finish === 'concrete') base.lerp(new Color('#898d86'), 0.21)
  if (finish === 'rain') base.lerp(new Color('#506373'), 0.14)
  context.fillStyle = finish === 'concrete' || finish === 'rain' ? base.getStyle() : color
  context.fillRect(0, 0, size, size)
  const random = seededRandom(scenario.seed)
  for (let index = 0; index < 34; index++) {
    const x = random() * size
    const y = random() * size
    const radius = 18 + random() * 83
    const tint = context.createRadialGradient(x, y, 0, x, y, radius)
    tint.addColorStop(0, random() < 0.52 ? '#13252e16' : '#b0bbb50c')
    tint.addColorStop(1, '#00000000')
    context.fillStyle = tint
    context.fillRect(x - radius, y - radius, radius * 2, radius * 2)
  }
  for (let index = 0; index < 13200; index++) {
    context.fillStyle = random() < 0.51 ? (finish === 'concrete' ? '#15242c1b' : '#15242c28') : '#d9d2ae12'
    context.fillRect(random() * size, random() * size, 0.35 + random() * 1.25, 0.4 + random() * 1.2)
  }
  if (finish === 'waterfront') {
    for (const [x, y] of [[size * 0.12, size * 0.38], [size * 0.78, size * 0.66], [size * 0.92, size * 0.24]]) {
      const puddle = context.createRadialGradient(x, y, 0, x, y, 84)
      puddle.addColorStop(0, '#b9d4dc31')
      puddle.addColorStop(0.67, '#9eb6c01c')
      puddle.addColorStop(1, '#bed5d200')
      context.fillStyle = puddle
      context.fillRect(x - 84, y - 84, 168, 168)
    }
  }
  context.setTransform(size / width, 0, 0, size / length, size / 2, size / 2)
  if (finish === 'rain' || finish === 'wash') paintRunoff(context, scenario, finish, random)
  if (finish === 'concrete') paintControlJoints(context, scenario, random)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return map
}

export class SceneArt {
  readonly palette: Palette
  readonly decorations = new Group()
  readonly surfaces = new Group()
  readonly lowShadows = new Group()
  private readonly materials = new Map<string, Material>()
  private readonly owned = new Set<CanvasTexture>()
  private readonly random: () => number
  private readonly occupied: Footprint[] = []
  private readonly landmark?: Obstacle
  private readonly winter: boolean

  constructor(readonly scenario: Scenario, readonly root: Group) {
    const original = palettes[scenario.theme]
    this.palette = {
      ...original,
      ground: `#${new Color(original.ground).multiplyScalar(0.94 + (scenario.seed % 13) * 0.009).getHexString()}`,
    }
    this.random = seededRandom(scenario.seed)
    this.winter = /\bwinter\b/i.test(scenario.place)
    const backdrop = (scenario.scenery ?? []).filter((obstacle) => obstacle.style === 'building' && obstacle.solid === false)
    const cameraDistance = (item: Obstacle) => item.x * cameraOffset.x + item.z * cameraOffset.z
    this.landmark = backdrop.reduce<Obstacle | undefined>((far, item) => !far || cameraDistance(item) < cameraDistance(far) ? item : far, undefined)
    root.add(this.surfaces, this.decorations, this.lowShadows)
  }

  surface(color: string, roughness = 0.85): Material {
    const key = `${color}:${roughness}`
    let material = this.materials.get(key)
    if (!material) {
      material = new MeshStandardMaterial({ color, roughness })
      this.materials.set(key, material)
    }
    return material
  }

  flat(color: string, opacity = 1): MeshBasicMaterial {
    const key = `flat:${color}:${opacity}`
    let material = this.materials.get(key)
    if (!material) {
      material = new MeshBasicMaterial({ color, opacity, transparent: opacity < 1, depthWrite: opacity === 1 })
      this.materials.set(key, material)
    }
    return material as MeshBasicMaterial
  }

  box(parent: Object3D, x: number, y: number, z: number, width: number, height: number, depth: number, material: Material, shadow = true): Mesh {
    const mesh = new Mesh(solidBox, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(width, height, depth)
    mesh.castShadow = shadow
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  ground(parent: Object3D, x: number, y: number, z: number, width: number, depth: number, material: Material): Mesh {
    const mesh = new Mesh(solidBox, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(width, 0.001, depth)
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  private post(parent: Object3D, x: number, z: number, diameter: number, height: number, material: Material): Mesh {
    const mesh = new Mesh(postCylinder, material)
    mesh.position.set(x, height / 2, z)
    mesh.scale.set(diameter, height, diameter)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }

  private styleGround(parent: Group, width: number, length: number): void {
    const finish = groundFinish(this.scenario.place)
    const map = groundGrain(this.palette.ground, this.scenario, width, length, finish)
    this.owned.add(map)
    const roughness = finish === 'concrete' ? 0.87 : finish === 'asphalt' ? 0.94 : 0.72
    const pavement = new MeshStandardMaterial({ map, roughness })
    this.materials.set('pavement', pavement)
    const ground = new Mesh(new PlaneGeometry(width, length), pavement)
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    parent.add(ground)
  }

  private softShade(name: string, alpha: string, blur: number): Material {
    const cached = this.materials.get(name)
    if (cached) return cached
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const context = canvas.getContext('2d')!
    context.fillStyle = alpha
    context.filter = `blur(${blur}px)`
    context.beginPath()
    context.roundRect(14, 13, 99, 99, 8)
    context.fill()
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    this.owned.add(map)
    const material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
    this.materials.set(name, material)
    return material
  }

  private plinthShadow(stage: Group, width: number, length: number): void {
    const backdrop = new Mesh(signGeometry, this.softShade('plinth shadow', '#0710189c', 7))
    backdrop.rotation.x = -Math.PI / 2
    backdrop.position.set(0.56, -1.71, 0.90)
    backdrop.scale.set(width + 9, length + 9, 1)
    stage.add(backdrop)
  }

  private fallbackShadow(obstacle: Obstacle, height: number): void {
    const spread = height * 0.59
    const shadow = new Mesh(signGeometry, this.softShade('building shadow', '#12222b64', 8))
    const point = inZone(obstacle)
    point.position.x -= sunOffset.x / sunOffset.y * spread
    point.position.z -= sunOffset.z / sunOffset.y * spread
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.006
    shadow.scale.set(obstacle.width * 1.32 + spread, obstacle.length * 1.29 + spread, 1)
    point.add(shadow)
    this.lowShadows.add(point)
  }

  private reserveObstacles(objects: Iterable<Object3D>): void {
    const { x, z, yaw = 0 } = this.scenario.bounds
    const inverse = new Matrix4().makeRotationY(-yaw).multiply(new Matrix4().makeTranslation(-x, 0, -z))
    const transform = new Matrix4()
    const range = new Box3()
    const meshBounds = new Box3()
    for (const object of objects) {
      object.updateWorldMatrix(true, true)
      range.makeEmpty()
      object.traverse((node) => {
        if (!(node instanceof Mesh)) return
        const transparent = Array.isArray(node.material) ? node.material.every((material) => material.transparent) : node.material.transparent
        if (transparent) return
        if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
        meshBounds.copy(node.geometry.boundingBox!).applyMatrix4(transform.multiplyMatrices(inverse, node.matrixWorld))
        if (meshBounds.max.y > 0.06) range.union(meshBounds)
      })
      if (!range.isEmpty()) this.occupied.push({ left: range.min.x, right: range.max.x, start: range.min.z, end: range.max.z })
    }
  }

  private freeShoulder(x: number, width: number, start: number, end: number): [number, number][] {
    const left = x - width / 2 - dressingClearance
    const right = x + width / 2 + dressingClearance
    let free: [number, number][] = [[start, end]]
    for (const area of this.occupied) {
      if (area.right <= left || area.left >= right) continue
      const before = area.start - dressingClearance
      const after = area.end + dressingClearance
      free = free.flatMap(([from, to]): [number, number][] => {
        if (to <= before || from >= after) return [[from, to]]
        const remaining: [number, number][] = []
        if (from < before) remaining.push([from, before])
        if (to > after) remaining.push([after, to])
        return remaining
      })
    }
    return free
  }

  private reserveShoulder(x: number, width: number, start: number, end: number): void {
    this.occupied.push({ left: x - width / 2, right: x + width / 2, start, end })
  }

  private placeOnShoulder(x: number, ideal: number, width: number, length: number): number | undefined {
    const half = length / 2
    const edge = this.scenario.bounds.length / 2 + 2.85
    let best: number | undefined
    for (const [from, to] of this.freeShoulder(x, width, -edge, edge)) {
      if (to - from < length) continue
      const z = Math.max(from + half, Math.min(ideal, to - half))
      if (best === undefined || Math.abs(z - ideal) < Math.abs(best - ideal)) best = z
    }
    if (best !== undefined) this.reserveShoulder(x, width, best - half, best + half)
    return best
  }

  buildStage(obstacles: Iterable<Object3D>): void {
    const { bounds, theme } = this.scenario
    this.reserveObstacles(obstacles)
    const { width, length } = bounds
    const stage = inZone(bounds)
    this.surfaces.add(stage)
    const coastal = theme === 'coast'
    const extra = coastal ? 10 : 7.9
    const deckOffset = coastal ? -1.75 : 0
    const cement = this.surface(this.palette.shoulder)
    const edge = this.surface('#798788')
    const topSoil = this.surface(new Color(this.palette.shoulder).lerp(new Color(this.palette.plinth), 0.52).getStyle())
    this.plinthShadow(stage, width + extra, length + 6.1)
    this.box(stage, deckOffset, -1.08, 0, width + extra + 0.6, 0.87, length + 6.75, this.surface(this.palette.plinth), false)
    this.box(stage, deckOffset, -0.38, 0, width + extra, 0.69, length + 6.1, topSoil, false)
    this.styleGround(stage, width + 0.22, length + 0.22)
    this.box(stage, 0, -0.185, 0, width + 0.07, 0.30, length + 0.07, this.surface(this.palette.ground), false)
    const edgePaint = this.flat('#d9c88f', 0.43)
    for (const side of [-1, 1]) {
      this.box(stage, side * (width / 2 + 1.23), -0.013, 0, 2.17, 0.039, length + 3.3, cement, false)
      this.box(stage, 0, -0.017, side * (length / 2 + 0.66), width + 0.06, 0.033, 1.24, cement, false)
      this.box(stage, side * (width / 2 + 0.17), 0.025, 0, 0.26, 0.096, length + 0.4, edge, false)
      this.box(stage, 0, 0.025, side * (length / 2 + 0.17), width + 0.08, 0.096, 0.26, edge, false)
      this.ground(stage, side * (width / 2 - 0.09), 0.010, 0, 0.068, length - 0.12, edgePaint)
      this.ground(stage, 0, 0.010, side * (length / 2 - 0.09), width - 0.12, 0.068, edgePaint)
    }
    const dressing = inZone(bounds)
    this.decorations.add(dressing)
    const seams = this.surface(new Color(this.palette.shoulder).multiplyScalar(0.60).getStyle())
    for (let z = -length / 2 - 1.44; z < length / 2 + 1.45; z += 1.85) {
      for (const side of [-1, 1]) this.ground(dressing, side * (width / 2 + 1.26), 0.009, z, 1.95, 0.026, seams)
    }
    if (coastal) this.harbor(dressing, width, length)
    if (theme === 'garage' || theme === 'industry') this.perimeterBarrier(dressing, width, length)
    if (theme === 'garden' || theme === 'alpine') this.gardenEdge(dressing, width, length)
    if (this.winter) this.plowedShoulders(dressing, width, length)
    this.streetDetails(dressing, width, length)
    this.addLamps(dressing, width, length)
  }

  private harbor(parent: Group, width: number, length: number): void {
    const pier = this.surface('#91735c')
    const water = this.surface('#396f78', 0.50)
    const coping = this.surface('#aaa08a')
    this.box(parent, -width / 2 - 4.61, -0.066, 0, 4.2, 0.11, length + 6.03, water, false)
    const pierX = -width / 2 - 3.09
    const pierLength = Math.min(length * 0.26, 6.90)
    const pierZ = this.placeOnShoulder(pierX, length * 0.27, 1.69, pierLength)
    if (pierZ !== undefined) this.box(parent, pierX, 0.055, pierZ, 1.69, 0.16, pierLength, pier)
    const copingX = -width / 2 - 2.43
    const edge = length / 2 + 2.92
    for (const [start, end] of this.freeShoulder(copingX, 0.28, -edge, edge)) {
      if (end - start >= 0.33) this.box(parent, copingX, -0.055, (start + end) / 2, 0.28, 0.26, end - start, coping, false)
    }
    const trim = this.surface('#525e58', 0.72)
    for (let z = -length / 2 - 2; z < length / 2 + 2; z += 2.65) {
      const x = -width / 2 - 2.42
      const bollardZ = this.placeOnShoulder(x, z, 0.23, 0.13)
      if (bollardZ !== undefined) {
        this.post(parent, x, bollardZ, 0.13, 0.48, trim)
        this.box(parent, x, 0.40, bollardZ, 0.23, 0.063, 0.13, trim, false)
      }
      if (this.random() > 0.26) {
        const wave = this.flat('#a4bdba', 0.28)
        const ripple = this.ground(parent, -width / 2 - 2.78 - this.random() * 3.72, -0.009, z, 0.027, 0.41 + this.random() * 1.44, wave)
        ripple.name = 'Batchable ground marks'
      }
    }
    if (/ferry|dispatch|fleet/i.test(this.scenario.place)) {
      const x = -width / 2 - 5.16
      const z = this.placeOnShoulder(x + 0.79, length * 0.23, 1.83, 2.88)
      if (z === undefined) return
      const gantry = this.surface('#a88a5e', 0.76)
      for (const end of [-1, 1]) this.box(parent, x, 1.31, z + end * 1.23, 0.23, 2.61, 0.23, gantry)
      this.box(parent, x, 2.64, z, 0.24, 0.26, 2.88, gantry)
      this.box(parent, x + 0.81, 2.71, z, 1.77, 0.19, 0.24, gantry)
      this.box(parent, x + 1.59, 2.11, z, 0.048, 1.06, 0.047, trim)
    }
  }

  private perimeterBarrier(parent: Group, width: number, length: number): void {
    const cement = this.surface(this.palette.trim)
    const rail = this.surface('#c6af77', 0.57)
    const x = width / 2 + 2.9
    const edge = length / 2 + 1.75
    for (const [start, end] of this.freeShoulder(x, 0.33, -edge, edge)) {
      const span = end - start
      if (span < 0.55) continue
      this.reserveShoulder(x, 0.33, start, end)
      this.box(parent, x, 0.17, (start + end) / 2, 0.33, 0.43, span, cement)
      this.box(parent, x, 0.94, (start + end) / 2, 0.077, 0.077, span, rail)
      const sections = Math.ceil(span / 2.75)
      for (let section = 0; section <= sections; section++) {
        this.box(parent, x, 0.62, start + 0.17 + (span - 0.34) * section / sections, 0.09, 0.64, 0.09, rail)
      }
    }
  }

  private snowBank(parent: Group, x: number, y: number, z: number, width: number, height: number, length: number,
    geometry = snowBankGeometry): Mesh {
    const bank = new Mesh(geometry, this.surface('#d0dcd9', 0.98))
    bank.position.set(x, y, z)
    bank.scale.set(width, height, length)
    bank.receiveShadow = true
    parent.add(bank)
    return bank
  }

  private plowedShoulders(parent: Group, width: number, length: number): void {
    const banks = [
      [-1, -0.36, 0.13, 0.74, 0.20], [-1, 0.27, 0.19, 0.83, 0.25],
      [1, -0.39, 0.11, 0.88, 0.22], [1, 0.08, 0.16, 0.77, 0.24],
    ]
    for (const [side, center, reach, breadth, height] of banks) {
      const x = side * (width / 2 + 1.82)
      const z = this.placeOnShoulder(x, length * center, breadth * 1.05, length * reach)
      if (z !== undefined) this.snowBank(parent, x, 0.008, z, breadth, height, length * reach)
    }
  }

  private gardenEdge(parent: Group, width: number, length: number): void {
    const lawn = this.surface(this.palette.plants)
    const darkerLeaf = this.surface('#485f43')
    const stone = this.surface('#8d907d')
    const top = this.surface(/winter|lodge/i.test(this.scenario.place) ? '#ced0be' : '#aaa68c')
    for (const [side, start, bedLength] of [[-1, -0.20, 0.37], [1, -0.25, 0.22], [1, 0.24, 0.13]]) {
      const x = side * (width / 2 + 2.89)
      const bed = length * bedLength
      const z = this.placeOnShoulder(x, length * start, 1.85, bed)
      if (z === undefined) continue
      this.box(parent, x, 0.04, z, 1.85, 0.17, bed, stone)
      this.box(parent, x, 0.15, z, 1.78, 0.07, bed - 0.01, top)
      this.box(parent, x, 0.198, z, 1.47, 0.045, bed - 0.23, lawn)
      if (this.winter) this.snowBank(parent, x, 0.217, z + bed * 0.06, 1.41, 0.19, bed * 0.83)
      for (let section = -bed / 2 + 0.75; section < bed / 2 - 0.55; section += 1.23) {
        const plant = new Mesh(shrub, this.random() < 0.55 ? lawn : darkerLeaf)
        plant.position.set(x + (this.random() - 0.5) * 0.50, 0.45, z + section)
        plant.scale.set(0.40, 0.32 + this.random() * 0.16, 0.51)
        plant.rotation.y = this.random() * Math.PI
        plant.castShadow = plant.receiveShadow = true
        parent.add(plant)
      }
    }
  }

  private streetDetails(parent: Group, width: number, length: number): void {
    const theme = this.scenario.theme
    const trim = this.surface(this.palette.trim)
    const timber = this.surface('#a27858')
    const bronze = this.surface('#675c4a')
    const clay = this.surface('#a76b51')
    const ivory = this.surface('#d6c3a0')
    const leaf = this.surface(this.palette.plants)
    const seam = this.flat('#233c43', 0.19)
    const utility = theme === 'industry' || theme === 'garage'
    for (const side of [-1, 1]) {
      const x = side * (width / 2 + 1.27)
      for (const [index, z] of gutterRows(length, side).entries()) {
        const drainX = side * (width / 2 - 0.27)
        for (let rib = 0; rib < 5; rib++) {
          const drain = this.ground(parent, drainX, 0.014, z - 0.15 + rib * 0.075, 0.25, 0.024, seam)
          drain.name = 'Batchable ground marks'
        }
        if (utility) {
          const pallet = this.placeOnShoulder(x, z, 0.77, 1.12)
          if (pallet === undefined) continue
          for (let strip = -1; strip <= 1; strip++) this.box(parent, x + strip * 0.28, 0.045, pallet, 0.21, 0.12, 1.12, timber)
          this.box(parent, x, 0.29, pallet, 0.75, 0.44, 0.99, trim)
          this.box(parent, x, 0.52, pallet, 0.77, 0.04, 1.02, ivory)
        } else if (index === 0 || side < 0) {
          const planter = this.placeOnShoulder(x, z - 0.8, 0.56, 0.69)
          if (planter !== undefined) {
            this.box(parent, x, 0.16, planter, 0.56, 0.37, 0.69, clay)
            this.box(parent, x, 0.37, planter, 0.50, 0.16, 0.59, leaf)
          }
          const bench = this.placeOnShoulder(x + side * 0.004, z + 0.35, 0.56, 1.22)
          if (bench !== undefined) {
            this.box(parent, x, 0.28, bench, 0.55, 0.095, 1.22, timber)
            this.box(parent, x + side * 0.24, 0.47, bench, 0.083, 0.31, 1.22, timber)
            for (const end of [-0.42, 0.42]) this.box(parent, x, 0.11, bench + end, 0.26, 0.25, 0.12, bronze)
          }
        }
      }
    }
  }

  private addLamps(parent: Group, width: number, length: number): void {
    const dark = this.surface(this.palette.plinth, 0.66)
    const night = this.scenario.theme === 'night'
    const lamp = night ? this.practicalLight() : this.flat('#fff0c7', 0.92)
    for (const [x, ideal] of [[-width / 2 - 1.0, -length * 0.41], [width / 2 + 1.03, length * 0.37]]) {
      const roadward = -Math.sign(x)
      const head = night ? x + roadward * 0.18 : x
      const z = this.placeOnShoulder(night ? x + roadward * 0.18 : x, ideal, night ? 0.49 : 0.32, 0.66)
      if (z === undefined) continue
      this.post(parent, x, z, 0.13, 3.1, dark)
      this.box(parent, head, 3.02, z, night ? 0.49 : 0.32, 0.14, 0.66, dark)
      this.box(parent, head, 2.94, z, 0.28, 0.046, 0.47, lamp, false)
      if (night) this.addLightPool(parent, head + roadward * 0.59, z, 7.2, 6.3)
    }
  }

  private practicalLight(): Material {
    return this.flat('#efbf87')
  }

  private addLightPool(parent: Group, x: number, z: number, width: number, length: number): void {
    const key = 'night practical light spill'
    let material = this.materials.get(key)
    if (!material) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const context = canvas.getContext('2d')!
      const falloff = context.createRadialGradient(64, 64, 1, 64, 64, 63)
      falloff.addColorStop(0, '#ffd18b72')
      falloff.addColorStop(0.30, '#f1a85944')
      falloff.addColorStop(0.61, '#dc853319')
      falloff.addColorStop(1, '#dc853300')
      context.fillStyle = falloff
      context.fillRect(0, 0, 128, 128)
      const map = new CanvasTexture(canvas)
      map.colorSpace = SRGBColorSpace
      this.owned.add(map)
      material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
      this.materials.set(key, material)
    }
    const pool = new Mesh(signGeometry, material)
    pool.rotation.x = -Math.PI / 2
    pool.position.set(x, 0.018, z)
    pool.scale.set(width, length, 1)
    pool.name = 'Batchable ground marks'
    parent.add(pool)
  }

  trees(): Rectangle[] {
    if (this.scenario.theme === 'garage' || this.scenario.theme === 'industry') return []
    const bounds = this.scenario.bounds
    const rotation = bounds.yaw ?? 0
    const natural = this.scenario.theme === 'garden' || this.scenario.theme === 'alpine'
    const placements = natural ? [[1, -0.44], [1, -0.32], [1, 0.18], [1, 0.33], [-1, -0.29], [-1, 0.24], [-1, 0.41]]
      : this.scenario.theme === 'coast' ? [[1, -0.39], [1, 0.28]] : [[1, -0.43], [-1, 0.32], [-1, 0.45]]
    return placements.map(([side, ratio]) => {
      const x = side * (bounds.width / 2 + 2.87 + this.random() * 0.47)
      const z = ratio * bounds.length + (this.random() - 0.5) * 1.24
      const size = 0.60 + this.random() * 0.26
      return {
        x: bounds.x + x * Math.cos(rotation) + z * Math.sin(rotation),
        z: bounds.z - x * Math.sin(rotation) + z * Math.cos(rotation),
        width: size, length: size, yaw: this.random() * Math.PI * 2,
      }
    })
  }

  placeTree(tree: Rectangle, width: number, length: number): Point | undefined {
    const bounds = this.scenario.bounds
    const local = stageLocal(tree, bounds)
    const yaw = local.yaw ?? 0
    const cos = Math.abs(Math.cos(yaw))
    const sin = Math.abs(Math.sin(yaw))
    const z = this.placeOnShoulder(local.x, local.z, cos * width + sin * length, sin * width + cos * length)
    if (z === undefined) return
    const rotation = bounds.yaw ?? 0
    return {
      x: bounds.x + local.x * Math.cos(rotation) + z * Math.sin(rotation),
      z: bounds.z - local.x * Math.sin(rotation) + z * Math.cos(rotation),
    }
  }

  buildProp(obstacle: Obstacle): Group {
    const group = inZone(obstacle)
    const { width, length, style } = obstacle
    const base = obstacle.base ?? 0
    const defaults: Partial<Record<Obstacle['style'], number>> = { curb: 0.135, bollard: 1.18, planter: 0.55, crate: 0.92, barrier: 0.58, island: 0.155, wall: 1.03, building: 3.4, gate: 1.4, cone: 0.61, roof: 0.17 }
    const height = obstacle.height ?? defaults[style] ?? 0.62
    const material = this.surface(obstacle.color ?? this.palette.shoulder)
    const shaded = this.surface(new Color(obstacle.color ?? this.palette.shoulder).multiplyScalar(0.73).getStyle())
    const light = this.surface(new Color(obstacle.color ?? this.palette.shoulder).lerp(new Color('#e3d9c5'), 0.35).getStyle())
    const hairpinTerrace = this.scenario.family === 'S06' && obstacle.id === 'Inner terrace'
    if (style === 'building') {
      if (this.scenario.scenery?.includes(obstacle)) this.fallbackShadow(obstacle, height)
      if (hairpinTerrace) this.stairCore(group, obstacle, height, material)
      else if (obstacle.solid !== false) {
        const structure = new Group()
        this.building(structure, obstacle, height)
        // Eaves, awnings, and cladding share the obstacle's collision footprint.
        const footprint = new Box3().setFromObject(structure)
        structure.scale.set(width / (2 * Math.max(-footprint.min.x, footprint.max.x)), 1,
          length / (2 * Math.max(-footprint.min.z, footprint.max.z)))
        group.add(structure)
      }
      else if (obstacle === this.landmark) this.buildLandmark(group, obstacle, height)
      else this.annex(group, obstacle, height)
      return group
    }
    if (style === 'roof') {
      this.box(group, 0, base + height / 2, 0, width, height, length, this.flat(obstacle.color ?? '#a0aea1', 0.23), false)
      this.ground(group, 0, 0.015, 0, width, length, this.flat('#e5b65e', 0.16))
      const stripes = this.flat('#f3d291', 0.68)
      for (const side of [-1, 1]) this.ground(group, 0, 0.025, side * (length / 2 - 0.064), width, 0.128, stripes)
      const clearance = obstacle.model ?? `${base.toFixed(2)} m`
      const label = new Mesh(signGeometry, this.clearanceSign(clearance))
      label.position.set(0, 0.036, -length / 2 - 0.93)
      const yaw = obstacle.yaw ?? 0
      const upright = Math.sin(yaw) * -cameraOffset.x + Math.cos(yaw) * -cameraOffset.z > 0
      label.rotation.set(-Math.PI / 2, 0, upright ? Math.PI : 0)
      label.scale.set(Math.min(width * 0.82, 5.7), 1.30, 1)
      group.add(label)
      return group
    }
    if (obstacle.solid === false) {
      this.ground(group, 0, 0.016, 0, width, length, this.flat(obstacle.color ?? this.palette.shoulder, 0.31))
      return group
    }
    if (style === 'cone') {
      this.box(group, 0, 0.031, 0, width, 0.062, length, shaded)
      const cone = new Mesh(coneGeometry, material)
      cone.position.y = height / 2 + 0.03
      cone.scale.set(width * 0.80, height, length * 0.80)
      cone.castShadow = true
      group.add(cone)
      const stripe = new Mesh(capCylinder, this.surface('#eee1c7'))
      stripe.position.y = height * 0.62
      stripe.scale.set(width * 0.38, height * 0.14, length * 0.38)
      group.add(stripe)
      return group
    }
    if (style === 'bollard') {
      this.box(group, 0, base + 0.079, 0, width, 0.158, length, shaded)
      const cylinder = new Mesh(postCylinder, material)
      cylinder.position.y = base + height / 2
      cylinder.scale.set(width * 0.91, height, length * 0.91)
      cylinder.castShadow = cylinder.receiveShadow = true
      group.add(cylinder)
      const band = new Mesh(capCylinder, this.surface('#e5d1a5'))
      band.position.y = base + height * 0.72
      band.scale.set(width * 0.94, 0.1, length * 0.94)
      group.add(band)
      return group
    }
    const cap = Math.min(height * 0.28, 0.11)
    this.box(group, 0, base + (height - cap) / 2, 0, width, height - cap, length, material)
    this.box(group, 0, base + height - cap / 2, 0, width, cap, length, light)
    if (style === 'curb' && obstacle.id === 'Raised curb') this.curbsideFootway(group, obstacle)
    if (this.scenario.family === 'C07' && obstacle.id === 'Inside return') this.cornerCourt(group, obstacle, base + height)
    if (style === 'planter' || style === 'island') {
      this.box(group, 0, base + height + 0.026, 0, width * 0.87, 0.05, length * 0.80, this.surface(this.palette.plants))
      if (this.winter) {
        const outer = obstacle.id === 'Bypass shoulder'
        const bank = this.snowBank(group, width * (outer ? 0.06 : -0.035), base + height + 0.048,
          length * (outer ? 0.095 : -0.03), width * (outer ? 0.66 : 0.79), outer ? 0.13 : 0.18,
          length * (outer ? 0.63 : 0.78), outer ? snowBankGeometry : snowPatchGeometry)
        if (outer) bank.rotation.y = Math.PI
      }
    }
    if (hairpinTerrace) this.terraceLandmark(group, obstacle, base + height + 0.051)
    if (style === 'crate') {
      for (const side of [-1, 1]) this.box(group, side * width * 0.34, base + height + 0.027, 0, 0.083, 0.054, length * 0.92, shaded)
    }
    if (style === 'barrier' || style === 'gate') {
      const stripe = this.surface('#e0b063')
      for (let x = -width / 2 + 0.18; x < width / 2 - 0.1; x += 0.46) {
        this.box(group, x, base + height + 0.012, 0, 0.14, 0.024, length * 0.84, stripe, false)
      }
    }
    return group
  }

  /** These details sit on the non-drivable return, inset from the corner edge. */
  private cornerCourt(group: Group, obstacle: Obstacle, floor: number): void {
    const { width, length } = obstacle
    const x = this.inwardSide(obstacle) * width * 0.27
    if (this.scenario.theme === 'industry') {
      const rack = this.surface('#736251')
      const bricks = this.surface('#a66b55')
      const fired = this.surface('#b8896d')
      for (const [row, offset] of [0.35, 0.20, 0.05].entries()) {
        const z = length * offset
        this.box(group, x, floor + 0.06, z, 4.0, 0.12, 1.0, rack)
        for (let pile = 0; pile < 5; pile++) {
          const offsetX = x + (pile - 2) * 0.74
          for (const side of [-1, 1]) this.box(group, offsetX, floor + 0.23, z + side * 0.22, 0.62, 0.22, 0.34, bricks)
          if ((row + pile) % 3 !== 0) this.box(group, offsetX, floor + 0.43, z, 0.44, 0.18, 0.70, fired)
        }
      }
      return
    }

    if (this.scenario.theme === 'garden') {
      // Neat, low tea hedges use the same stone and foliage treatment as the garden edge.
      for (const offset of [0.33, 0.15, -0.03]) this.plantedBed(group, x, length * offset, floor, 3.95, 1.38, 0.29)
      return
    }

    const casing = this.surface('#768b90')
    const grilles = this.surface('#425d65')
    for (const offset of [0.34, 0.13]) {
      const z = length * offset
      this.box(group, x, floor + 0.23, z, 2.82, 0.46, 1.24, casing)
      this.box(group, x, floor + 0.475, z, 2.45, 0.045, 1.04, grilles)
      for (let louver = -3; louver <= 3; louver++) {
        this.box(group, x + louver * 0.34, floor + 0.513, z, 0.115, 0.038, 0.92, casing)
      }
    }
  }

  private plantedBed(group: Group, x: number, z: number, floor: number, width: number, length: number, rimHeight: number): void {
    const stone = this.surface('#969584')
    const soil = this.surface('#586756')
    const leaf = this.surface(this.palette.plants)
    this.box(group, x, floor + rimHeight / 2, z, width, rimHeight, length, stone)
    this.box(group, x, floor + rimHeight + 0.022, z, width - 0.31, 0.042, length - 0.32, soil)
    for (let shrubIndex = -2; shrubIndex <= 2; shrubIndex++) {
      const plant = new Mesh(shrub, leaf)
      plant.position.set(x + shrubIndex * width * 0.155, floor + rimHeight + 0.17, z)
      plant.scale.set(width * 0.092, 0.19, length * 0.29)
      plant.rotation.y = shrubIndex * 0.64
      plant.castShadow = plant.receiveShadow = true
      group.add(plant)
    }
  }

  private terraceLandmark(group: Group, obstacle: Obstacle, floor: number): void {
    const { width, length } = obstacle
    if (this.scenario.theme === 'garden') {
      for (const [row, offset] of [0.31, 0.13, -0.05].entries()) {
        this.plantedBed(group, 0, length * offset, floor, width * 0.75, length * 0.15, 0.25 + row * 0.10)
      }
      return
    }

    // Two pump housings and their linking pipe mark the reservoir service island.
    const housing = this.surface('#69878b')
    const pipe = this.surface('#465f65')
    const valves = this.surface('#b19772')
    const z = length * 0.31
    this.box(group, 0, floor + 0.085, z, width * 0.72, 0.17, 2.12, pipe)
    this.box(group, 0, floor + 0.55, z, width * 0.68, 0.27, 0.31, pipe)
    for (const side of [-1, 1]) {
      const x = side * width * 0.18
      this.box(group, x, floor + 0.46, z, 1.07, 0.63, 1.48, housing)
      const valve = new Mesh(capCylinder, valves)
      valve.position.set(x, floor + 0.84, z + 0.15)
      valve.scale.set(0.54, 0.115, 0.54)
      valve.castShadow = valve.receiveShadow = true
      group.add(valve)
    }
  }

  private stairCore(group: Group, obstacle: Obstacle, height: number, concrete: Material): void {
    const { width, length } = obstacle
    const frame = this.surface('#435d65')
    const glass = this.surface('#87a5a8', 0.40)
    const roof = this.surface(this.palette.roof)
    const z = length * 0.18
    this.box(group, 0, height / 2, 0, width, height, length, concrete)
    this.box(group, 0, height + 0.045, 0, width * 0.88, 0.09, length * 0.89, roof)
    this.box(group, 0, height + 0.34, z, width * 0.66, 0.58, length * 0.48, glass)
    for (const side of [-1, 1]) {
      const x = side * width * 0.34
      this.box(group, x, height + 0.655, z, 0.095, 0.095, length * 0.50, frame)
      for (const section of [-0.24, -0.12, 0, 0.12, 0.24]) {
        this.box(group, x, height + 0.37, z + length * section, 0.10, 0.58, 0.085, frame)
      }
    }
    for (const section of [-0.24, -0.12, 0, 0.12, 0.24]) {
      this.box(group, 0, height + 0.646, z + length * section, width * 0.68, 0.08, 0.075, frame)
    }
  }

  private curbsideFootway(group: Group, obstacle: Obstacle): void {
    const bounds = this.scenario.bounds
    const yaw = bounds.yaw ?? 0
    const localX = (obstacle.x - bounds.x) * Math.cos(yaw) - (obstacle.z - bounds.z) * Math.sin(yaw)
    const gap = bounds.width / 2 - Math.abs(localX) - obstacle.width / 2
    const width = Math.min(gap, 2.2)
    if (width < 0.61) return
    const x = -this.inwardSide(obstacle) * (obstacle.width + width) / 2
    const length = obstacle.length - 0.08
    const stone = this.surface(new Color(this.palette.shoulder).multiplyScalar(0.68).getStyle())
    const joint = this.surface(new Color(this.palette.shoulder).multiplyScalar(0.49).getStyle())
    this.ground(group, x, 0.004, 0, width, length, stone)
    for (let z = -length / 2 + 1.06; z < length / 2 - 0.02; z += 1.58) {
      this.ground(group, x, 0.009, z, width - 0.023, 0.032, joint)
    }
  }

  private clearanceSign(clearance: string): Material {
    const key = `clearance:${clearance}`
    const cached = this.materials.get(key)
    if (cached) return cached
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 96
    const context = canvas.getContext('2d')!
    context.fillStyle = '#252d2f'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.strokeStyle = '#f7d57e'
    context.lineWidth = 5
    context.strokeRect(6, 6, 372, 84)
    context.fillStyle = '#f7d57e'
    context.font = '800 55px sans-serif'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(`MAX ${clearance}`, 192, 49, 340)
    const map = new CanvasTexture(canvas)
    map.colorSpace = SRGBColorSpace
    this.owned.add(map)
    const material = new MeshBasicMaterial({ map, toneMapped: false })
    this.materials.set(key, material)
    return material
  }

  private inwardSide(obstacle: Obstacle): number {
    const { x, z } = this.scenario.bounds
    const yaw = obstacle.yaw ?? 0
    return Math.sign((x - obstacle.x) * Math.cos(yaw) - (z - obstacle.z) * Math.sin(yaw)) || 1
  }

  private annex(group: Group, obstacle: Obstacle, fullHeight: number): void {
    const { width, length } = obstacle
    const side = this.inwardSide(obstacle)
    const height = fullHeight * 0.58
    const wall = this.surface(new Color(this.palette.trim).lerp(new Color('#aaa494'), 0.45).getStyle())
    const roof = this.surface('#515f62')
    const door = this.surface('#374c54')
    this.box(group, 0, height / 2, length * 0.12, width * 0.7, height, length * 0.70, wall)
    this.box(group, 0, height + 0.07, length * 0.12, width * 0.76, 0.17, length * 0.76, roof)
    this.box(group, side * (width * 0.35 + 0.02), height * 0.35, length * 0.04, 0.06, height * 0.7, length * 0.17, door, false)
    this.box(group, 0, height + 0.22, length * 0.22, width * 0.26, 0.18, length * 0.18, door)
    if (this.winter) this.snowBank(group, width * 0.07, height + 0.153, length * 0.02, width * 0.60, 0.11, length * 0.51, snowPatchGeometry)
    if (this.scenario.theme === 'night') {
      this.box(group, side * (width * 0.35 + 0.06), height * 0.63, length * 0.04, 0.025, 0.105, length * 0.13, this.practicalLight(), false)
    }
  }

  private buildLandmark(group: Group, obstacle: Obstacle, originalHeight: number): void {
    const place = this.scenario.place.toLowerCase()
    const motif = landmarks.find(([pattern]) => pattern.test(place))?.[1] ?? themeLandmarks[this.scenario.theme]
    const { width, length } = obstacle
    const side = this.inwardSide(obstacle)
    const night = this.scenario.theme === 'night'
    const chalk = this.surface('#bdb39d')
    const steel = this.surface('#50676a')
    const shade = this.surface('#334e57')
    const warmGlass = this.surface(night ? '#bb926b' : '#759197', 0.54)
    const accent = this.surface(obstacle.color ?? this.palette.trim)

    if (motif === 'street') {
      const floors = [0.69, 1.0, 0.79]
      const wall = ['#a47b65', '#b49d83', '#8a8881'].map((color) => this.surface(color))
      const slate = this.surface('#435760')
      for (const [index, portion] of floors.entries()) {
        const h = originalHeight * portion
        const z = (index - 1) * length / 3
        const house = new Group()
        house.position.z = z
        group.add(house)
        const section = length / 3 - 0.055
        this.box(house, 0, h / 2, 0, width * 0.93, h, section, wall[index])
        this.addGable(house, width * 0.99, section + 0.032, h, 0.69 + index * 0.11, slate)
        this.box(house, -side * width * 0.11, h + 0.90, section * 0.19, 0.22, 0.67, 0.33, wall[index])
        this.box(house, side * (width * 0.465 + 0.006), h * 0.28, section * 0.19, 0.05, h * 0.54, section * 0.22, shade, false)
        this.box(house, side * (width * 0.465 + 0.01), h * 0.60, -section * 0.14, 0.060, h * 0.25, section * 0.46, chalk, false)
        this.box(house, side * (width * 0.465 + 0.046), h * 0.60, -section * 0.14, 0.018, h * 0.18, section * 0.38, warmGlass, false)
      }
      return
    }

    if (motif === 'glasshouse') {
      const greenhouseHeight = originalHeight * 0.54
      const glass = this.surface('#7c9a8d', 0.52)
      const shadeGlass = this.surface('#839997', 0.49)
      this.box(group, 0, 0.36, 0, width, 0.72, length, accent)
      this.box(group, 0, greenhouseHeight / 2 + 0.18, 0, width * 0.94, greenhouseHeight - 0.38, length * 0.96, glass)
      this.addGable(group, width, length, greenhouseHeight, 1.08, shadeGlass)
      this.box(group, 0, greenhouseHeight + 1.10, 0, 0.072, 0.078, length * 1.025, steel)
      for (let z = -length * 0.47; z <= length * 0.48; z += length / 8) {
        for (const sign of [-1, 1]) {
          this.box(group, sign * width * 0.466, greenhouseHeight * 0.62, z, 0.073, greenhouseHeight * 0.75, 0.075, steel, false)
          const bar = this.box(group, sign * width / 4, greenhouseHeight + 0.56, z, Math.hypot(width * 0.54, 1.08), 0.058, 0.069, steel, false)
          bar.rotation.z = -sign * Math.atan2(1.08, width / 2)
        }
      }
      return
    }

    const height = motif === 'shop' ? originalHeight * 0.79 : originalHeight
    const wall = motif === 'civic' || motif === 'deck' ? chalk : accent
    this.box(group, 0, height / 2, 0, width, height, length, wall)
    this.box(group, 0, height + 0.07, 0, width + 0.21, 0.16, length + 0.26, steel)

    switch (motif) {
      case 'observatory':
        this.observatoryRoof(group, width, length, height)
        this.box(group, side * (width / 2 + 0.053), height * 0.45, 0, 0.092, 0.91, length * 0.77, shade, false)
        break
      case 'stands':
        this.bleachers(group, width, length, height)
        break
      case 'lodge': {
        const snow = /winter|lodge/i.test(place)
        const roof = this.surface(this.winter ? '#66767a' : snow ? '#a8b2b2' : '#525b57')
        const roofWidth = width + 0.57
        const roofLength = length + 0.51
        const roofBase = height + 0.09
        const rise = height * 0.39
        const timber = this.surface('#816955')
        this.addGable(group, roofWidth, roofLength, roofBase, rise, roof)
        if (this.winter) {
          const angle = Math.atan2(rise, roofWidth / 2)
          const slope = Math.hypot(roofWidth / 2, rise)
          for (const sign of [-1, 1]) {
            const deep = sign === side
            const cap = this.snowBank(group, sign * roofWidth * 0.233, roofBase + rise * 0.534,
              roofLength * (deep ? -0.04 : 0.09), slope * (deep ? 0.92 : 0.74), deep ? 0.18 : 0.12,
              roofLength * (deep ? 0.94 : 0.68), deep ? snowPatchGeometry : snowBankGeometry)
            cap.rotation.z = -sign * angle
          }
        }
        this.box(group, -side * width * 0.20, height + 0.94, -length * 0.19, 0.39, 1.39, 0.47, timber)
        this.box(group, side * (width / 2 + 0.09), height * 0.62, 0, 0.23, 0.19, length, timber, false)
        for (const z of [-0.37, -0.16, 0.08, 0.35]) this.box(group, side * (width / 2 + 0.051), height * 0.48, length * z, 0.10, height * 0.91, 0.12, timber, false)
        break
      }
      case 'civic':
        this.box(group, 0, height + 0.28, 0, width * 0.78, 0.34, length * 0.93, chalk)
        if (this.winter) this.snowBank(group, -side * width * 0.025, height + 0.448, -length * 0.035,
          width * 0.73, 0.17, length * 0.86, snowPatchGeometry)
        this.box(group, side * (width / 2 + 0.28), height * 0.70, 0, 0.62, 0.20, length * 0.62, chalk)
        for (const z of [-0.28, -0.1, 0.1, 0.28]) this.post(group, side * (width / 2 + 0.53), length * z, 0.15, height * 0.69, chalk)
        this.box(group, side * (width / 2 + 0.037), height * 0.32, 0, 0.075, height * 0.62, length * 0.38, shade, false)
        if (night) {
          this.box(group, side * (width / 2 + 0.082), height * 0.55, 0, 0.021, 0.16, length * 0.31, this.practicalLight(), false)
          this.addLightPool(group, side * (width / 2 + 0.92), 0, 3.8, length * 0.59)
        }
        break
      case 'deck':
        this.box(group, 0, height + 0.29, 0, width * 0.86, 0.47, length * 0.90, chalk)
        for (const story of [0.30, 0.68]) {
          this.box(group, side * (width / 2 + 0.023), height * story, 0, 0.055, height * 0.17, length * 0.89, shade, false)
          for (const z of [-0.38, -0.15, 0.15, 0.38]) this.box(group, side * (width / 2 + 0.044), height * story, length * z, 0.066, height * 0.26, 0.21, chalk, false)
        }
        break
      case 'shed': {
        this.industrialRoof(group, width, length, height)
        const insulated = /cold store/.test(place)
        const door = insulated ? this.surface('#b6b9ac') : steel
        const ochre = this.surface('#aa8a60')
        for (const offset of [-0.30, 0, 0.30]) {
          const z = length * offset
          this.box(group, side * (width / 2 + 0.024), height * 0.33, z, 0.070, height * 0.65, length * 0.22, shade, false)
          this.box(group, side * (width / 2 + 0.064), height * 0.31, z, 0.023, height * 0.53, length * 0.17, door, false)
          for (const bar of [0.12, 0.21, 0.30, 0.39, 0.48]) this.box(group, side * (width / 2 + 0.082), height * bar, z, 0.022, 0.028, length * 0.17, shade, false)
          this.box(group, side * (width / 2 + 0.22), height * 0.66, z, 0.48, 0.093, length * 0.25, ochre, true)
        }
        if (night) {
          const z = -length * 0.30
          this.box(group, side * (width / 2 + 0.13), height * 0.58, z, 0.028, 0.15, length * 0.15, this.practicalLight(), false)
          this.addLightPool(group, side * (width / 2 + 0.82), z, 3.3, length * 0.42)
        }
        break
      }
      case 'studio': {
        const sortingYard = night && /sorting yard/.test(place)
        this.box(group, side * (width / 2 + 0.31), height * 0.49, 0, 0.76, 0.22, length * 0.56, chalk)
        this.box(group, side * (width / 2 + 0.66), height * 0.49 + 0.112, 0, 0.052, 0.10, length * 0.51,
          night && !sortingYard ? this.practicalLight() : warmGlass, false)
        this.box(group, side * (width / 2 + 0.033), height * 0.29, 0, 0.048, height * 0.55, length * 0.48, shade, false)
        if (night) {
          const light = this.practicalLight()
          if (sortingYard) {
            // A pair of high service windows leaves the idle loading doors dark.
            for (const offset of [-0.16, -0.03]) {
              this.box(group, side * (width / 2 + 0.06), height * 0.69, length * offset, 0.035, 0.29, length * 0.095, light, false)
            }
          } else {
            const serviceDoor = /load-out|stage door|loading apron/.test(place)
            const offsets = serviceDoor ? [0.14] : [-0.16, 0.03]
            for (const offset of offsets) {
              this.box(group, side * (width / 2 + 0.066), height * 0.27, length * offset,
                0.03, height * (serviceDoor ? 0.12 : 0.21), length * 0.105, light, false)
            }
          }
          this.addLightPool(group, side * (width / 2 + 0.98), length * (sortingYard ? -0.10 : 0),
            3.9, length * (sortingYard ? 0.39 : 0.71))
        }
        break
      }
      case 'shop':
        this.addGable(group, width + 0.18, length + 0.27, height + 0.08, 0.72, steel)
        this.box(group, side * (width / 2 + 0.05), height * 0.40, 0, 0.073, height * 0.49, length * 0.66, warmGlass, false)
        this.box(group, side * (width / 2 + 0.26), height * 0.62, 0, 0.62, 0.14, length * 0.72, this.surface('#a66351'))
        for (let z = -length * 0.33; z < length * 0.34; z += 0.34) this.box(group, side * (width / 2 + 0.29), height * 0.62 + 0.077, z, 0.59, 0.015, 0.16, chalk, false)
        break
    }
  }

  private building(group: Group, obstacle: Obstacle, height: number): void {
    const { width, length } = obstacle
    const base = this.surface(obstacle.color ?? this.palette.trim)
    const roof = this.surface(this.palette.roof)
    const edge = this.surface(new Color(this.palette.roof).multiplyScalar(0.65).getStyle())
    const inset = this.surface('#293b42', 0.61)
    const glass = this.surface(this.scenario.theme === 'night' ? '#cda66e' : '#739297', 0.67)
    const theme = this.scenario.theme
    const place = this.scenario.place.toLowerCase()
    const sides = [-1, 1]
    this.box(group, 0, height / 2, 0, width, height, length, base)
    this.box(group, 0, height * 0.14, 0, width + 0.11, height * 0.28, length + 0.11, edge)
    this.box(group, 0, height + 0.08, 0, width + 0.28, 0.18, length + 0.28, roof)
    if (place.includes('observatory')) this.observatoryRoof(group, width, length, height)
    else if (place.includes('stadium')) this.bleachers(group, width, length, height)
    else if (theme === 'industry' || theme === 'garage') this.industrialRoof(group, width, length, height)
    else this.pitchedRoof(group, width, length, height, theme === 'garden' ? this.surface('#91a99a', 0.61) : roof)
    const storefront = theme === 'market' || theme === 'city' || theme === 'night'
    const units = Math.max(2, Math.floor(length / 1.5))
    for (const side of sides) {
      for (let index = 0; index < units; index++) {
        const z = ((index + 0.5) / units - 0.5) * length
        this.box(group, side * (width / 2 + 0.015), height * 0.62, z, 0.047, height * 0.27, length / units * 0.64, inset, false)
        this.box(group, side * (width / 2 + 0.043), height * 0.62, z, 0.027, height * 0.22, length / units * 0.55, glass, false)
        if (theme === 'industry') {
          this.box(group, side * (width / 2 + 0.04), height * 0.30, z, 0.077, height * 0.56, length / units * 0.67, inset, false)
          this.box(group, side * (width / 2 + 0.091), height * 0.29, z, 0.068, height * 0.49, length / units * 0.58, this.surface('#a2a99f'), false)
          for (let bar = 0; bar < 5; bar++) this.box(group, side * (width / 2 + 0.132), height * (0.12 + bar * 0.069), z, 0.022, 0.018, length / units * 0.54, edge, false)
        }
      }
      if (storefront) {
        this.box(group, side * (width / 2 + 0.23), height * 0.42, 0, 0.60, 0.14, length * 0.84, roof)
        for (let stripe = -length * 0.395; stripe < length * 0.42; stripe += 0.32) {
          this.box(group, side * (width / 2 + 0.27), height * 0.42 + 0.076, stripe, 0.63, 0.016, 0.155, this.surface('#b3a894'), false)
        }
      } else {
        this.box(group, side * (width / 2 + 0.063), height * 0.25, 0, 0.095, height * 0.48, length * 0.33, inset, false)
      }
    }
  }

  private addGable(group: Group, width: number, length: number, base: number, rise: number, material: Material): void {
    const roof = new Mesh(roofGeometry, material)
    roof.scale.set(width, rise, length)
    roof.position.y = base
    roof.castShadow = roof.receiveShadow = true
    group.add(roof)
  }

  private pitchedRoof(group: Group, width: number, length: number, height: number, material: Material): void {
    const rise = this.scenario.theme === 'garden' ? 0.90 : 0.77
    this.addGable(group, width + 0.25, length + 0.25, height + 0.14, rise, material)
    if (this.scenario.theme !== 'garden') {
      const brick = this.surface('#9f7861')
      for (const z of [-0.22, 0.27]) {
        this.box(group, width * 0.13, height + rise + 0.13, length * z, 0.42, 0.68, 0.48, brick)
        this.box(group, width * 0.13, height + rise + 0.49, length * z, 0.51, 0.085, 0.57, this.surface('#5e5b52'))
      }
    }
  }

  private industrialRoof(group: Group, width: number, length: number, height: number): void {
    const lid = this.surface('#a4a8a0', 0.61)
    const seam = this.surface('#626d6b')
    for (let z = -length * 0.38; z < length * 0.39; z += 0.45) {
      this.box(group, 0, height + 0.185, z, width * 0.90, 0.023, 0.078, seam, false)
    }
    for (const z of [-0.24, 0.25]) {
      this.box(group, width * 0.09, height + 0.33, length * z, width * 0.28, 0.33, length * 0.17, seam)
      this.box(group, width * 0.09, height + 0.52, length * z, width * 0.32, 0.09, length * 0.18, lid)
    }
  }

  private observatoryRoof(group: Group, width: number, length: number, height: number): void {
    const diameter = Math.min(width * 0.8, length * 0.65)
    const platform = new Mesh(capCylinder, this.surface('#656d76'))
    platform.position.y = height + 0.28
    platform.scale.set(diameter * 1.11, 0.34, diameter * 1.11)
    platform.castShadow = true
    group.add(platform)
    const top = new Mesh(dome, this.surface('#bfc2bd', 0.67))
    top.scale.set(diameter * 0.51, diameter * 0.39, diameter * 0.51)
    top.position.y = height + 0.44
    top.castShadow = true
    group.add(top)
    const hatch = this.surface('#777c7f')
    this.box(group, 0, height + 0.42 + diameter * 0.38, 0, diameter * 0.16, 0.09, diameter * 0.35, hatch)
  }

  private bleachers(group: Group, width: number, length: number, height: number): void {
    const concrete = this.surface('#aeada0')
    const seat = this.surface('#c09254')
    for (let row = 0; row < 5; row++) {
      const x = width * (0.35 - row * 0.16)
      this.box(group, x, height + 0.17 + row * 0.22, 0, width * 0.23, 0.24 + row * 0.44, length * 0.92, concrete)
      for (let z = -length * 0.39; z <= length * 0.4; z += 0.36) {
        this.box(group, x - 0.02, height + 0.34 + row * 0.44, z, width * 0.107, 0.08, 0.27, seat, false)
      }
    }
  }

  batch(group: Group): void {
    group.updateWorldMatrix(true, true)
    const meshes: Mesh[] = []
    const batches = new Map<string, Mesh[]>()
    group.traverse((object) => {
      if (!(object instanceof Mesh) || Array.isArray(object.material)) return
      if (object.material.transparent && object.name !== 'Batchable ground marks') return
      const attributes = Object.keys(object.geometry.attributes).sort().join(',')
      const id = `${object.material.uuid}:${object.castShadow}:${object.receiveShadow}:${!!object.geometry.index}:${attributes}`
      if (!batches.has(id)) batches.set(id, [])
      batches.get(id)!.push(object)
    })
    const inverse = group.matrixWorld.clone().invert()
    for (const candidates of batches.values()) {
      if (candidates.length < 2) continue
      const geometryCopies = candidates.map((mesh) => mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld)))
      const merged = mergeGeometries(geometryCopies)
      geometryCopies.forEach((geometry) => geometry.dispose())
      if (!merged) continue
      const batch = new Mesh(merged, candidates[0].material)
      batch.castShadow = candidates[0].castShadow
      batch.receiveShadow = candidates[0].receiveShadow
      meshes.push(batch)
      candidates.forEach((mesh) => mesh.removeFromParent())
    }
    if (meshes.length) group.add(...meshes)
  }

  dispose(): void {
    this.materials.forEach((material) => material.dispose())
    this.owned.forEach((texture) => texture.dispose())
  }
}
