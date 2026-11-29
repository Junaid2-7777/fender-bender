import {
  Box3, CanvasTexture, Color, DirectionalLight, Group, HemisphereLight, InstancedMesh, MathUtils, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, NeutralToneMapping, OrthographicCamera, PCFShadowMap, PlaneGeometry, Scene,
  SRGBColorSpace, Texture, Vector3, WebGLRenderer, type BufferGeometry, type Material, type Object3D,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { GuidedMove } from '../guided-navigation'
import type { Graphics, Obstacle, Point, Pose, Rectangle, Scenario } from '../scenario-types'
import { rectangleCorners, vehicleFootprints } from '../simulation'
import { Marks } from './marks'
import { cameraOffset, inZone, SceneArt, sunOffset } from './scene-art'

export interface WorldSnapshot {
  pose: Pose
  steering?: number
  braking?: boolean
  discontinuous?: boolean
  phase?: number
  step?: number
  lastContact?: Point | { point: Point } | null
}

export interface WorldAssists {
  focus?: Rectangle
  path?: readonly { pose: Pose; bodies?: readonly Rectangle[] }[]
  route?: GuidedMove
  contact?: Point
  bayIssue?: Point
  framingArea?: Rectangle
  dockInset?: number
  overview?: boolean
  /** Supply once when the compact layout changes. An empty list clears the offset. */
  compactHud?: readonly DOMRectReadOnly[]
  highContrast?: boolean
  reducedMotion?: boolean
}

export interface WorldLoadOptions {
  signal?: AbortSignal
  onProgress?: (fraction: number) => void
}

interface RawModel {
  scene: Group
  center: Vector3
  size: Vector3
}

interface SteeredWheel {
  pivot: Object3D
  axle: Group
  radius: number
}

interface BrakeLamp {
  material: MeshStandardMaterial
  restingLight: Color
  restingIntensity: number
}

interface SceneScope {
  controller: AbortController
  root: Group
  art: SceneArt
  marks: Marks
  scenario: Scenario
  raw: Map<string, RawModel>
  objects: Map<Obstacle, Group>
  decals: Map<string, MeshStandardMaterial>
  body?: Group
  trailer?: Group
  hitch?: Mesh
  frontWheels: SteeredWheel[]
  wheelPose: Pose
  brakeLamps: BrakeLamp[]
  braking: boolean
  phase: number
}

const orbit = new Vector3(cameraOffset.x, cameraOffset.y, cameraOffset.z).normalize()
const overhead = new Vector3(cameraOffset.x, 3.1, cameraOffset.z).normalize()
const defaultCameraCenter = new Vector3()
const modelKinds = {
  car: ['hatch', 'liftback', 'sedan', 'coupe', 'wagon', 'van', 'sport', 'kei'],
  suv: ['estate', 'utility', 'crossover', 'touring', 'sport', 'box'],
  truck: ['flat', 'bonnet', 'day', 'tow'],
  trailer: ['panel', 'box', 'utility', 'refrigerated', 'container', 'slat'],
} as const
type ModelKind = keyof typeof modelKinds

function modelFile(kind: ModelKind, model: string | undefined): string {
  const first = model?.toLowerCase().split(/[^a-z]+/)[0]
  if (kind === 'suv' && first === 'van') return 'car-van'
  if (kind === 'suv' && first === 'pickup') return 'suv-utility'
  const choices: readonly string[] = modelKinds[kind]
  return `${kind}-${first && choices.includes(first) ? first : choices[0]}`
}

function propModel(obstacle: Obstacle): string | undefined {
  switch (obstacle.style) {
    case 'car':
    case 'suv':
    case 'truck':
    case 'trailer':
      return modelFile(obstacle.style, obstacle.model)
    default:
      return undefined
  }
}

function makeShadow(): MeshBasicMaterial {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 7, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(0,0,0,0.51)')
  gradient.addColorStop(0.54, 'rgba(0,0,0,0.42)')
  gradient.addColorStop(0.84, 'rgba(0,0,0,0.12)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return new MeshBasicMaterial({ map: new CanvasTexture(canvas), transparent: true, depthWrite: false, toneMapped: false, opacity: 0.64 })
}

function meshResources(roots: Object3D[]) {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const instances = new Set<InstancedMesh>()
  for (const root of roots) {
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return
      if (object instanceof InstancedMesh) instances.add(object)
      if (object.geometry) geometries.add(object.geometry)
      if (Array.isArray(object.material)) object.material.forEach((material) => materials.add(material))
      else if (object.material) materials.add(object.material)
    })
  }
  return { geometries, materials, instances }
}

function levelMeshRoots(scope: SceneScope): Object3D[] {
  return [scope.root, ...scope.objects.values(), ...Array.from(scope.raw.values(), (asset) => asset.scene)]
}

function disposeMeshes(...roots: Object3D[]): void {
  const { geometries, materials } = meshResources(roots)
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((material) => material.dispose())
}

async function fetchModelFile(key: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const url = `${import.meta.env.BASE_URL}models/${key}.glb`
  if (import.meta.env.PROD && typeof DecompressionStream === 'function') {
    try {
      const response = await fetch(url + '.gz', { signal })
      if (response.ok) {
        const packed = await response.arrayBuffer()
        signal.throwIfAborted()
        // A host may serve the sidecar with Content-Encoding, which Fetch removes.
        if (packed.byteLength >= 12 && new DataView(packed).getUint32(0, true) === 0x46546c67) return packed
        const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
        const file = await new Response(stream).arrayBuffer()
        signal.throwIfAborted()
        return file
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`Could not load the ${key.replace('-', ' ')} model (${response.status}).`)
  return response.arrayBuffer()
}

type ScreenPoint = { x: number; y: number }
type ScreenRect = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>

interface ProjectedRegion {
  outline: ScreenPoint[]
  bounds: ScreenRect
  area: number
  weight: number
}

function polygonArea(points: readonly ScreenPoint[]): number {
  return Math.abs(points.reduce((sum, { x, y }, index) => {
    const next = points[(index + 1) % points.length]
    return sum + x * next.y - y * next.x
  }, 0)) / 2
}

function projectedRegion(points: ScreenPoint[], weight: number): ProjectedRegion {
  const hull = (ordered: readonly ScreenPoint[]): ScreenPoint[] => {
    const edge: ScreenPoint[] = []
    for (const point of ordered) {
      while (edge.length > 1) {
        const a = edge[edge.length - 2]
        const b = edge[edge.length - 1]
        if ((b.x - a.x) * (point.y - a.y) > (b.y - a.y) * (point.x - a.x)) break
        edge.pop()
      }
      edge.push(point)
    }
    edge.pop()
    return edge
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y)
  const bounds = {
    left: points[0].x, right: points[points.length - 1].x,
    top: Math.min(...points.map(point => point.y)), bottom: Math.max(...points.map(point => point.y)),
  }
  const outline = [...hull(points), ...hull(points.reverse())]
  return { outline, bounds, area: polygonArea(outline), weight }
}

function intersectionArea(region: ProjectedRegion, box: ScreenRect): number {
  const { bounds } = region
  if (bounds.left >= box.right || bounds.right <= box.left || bounds.top >= box.bottom || bounds.bottom <= box.top) return 0
  if (bounds.left >= box.left && bounds.right <= box.right && bounds.top >= box.top && bounds.bottom <= box.bottom) return region.area
  let points = region.outline
  const clip = (axis: keyof ScreenPoint, threshold: number, sign: number): void => {
    const inside: ScreenPoint[] = []
    for (const [index, a] of points.entries()) {
      const b = points[(index + 1) % points.length]
      const first = (a[axis] - threshold) * sign >= 0
      const second = (b[axis] - threshold) * sign >= 0
      if (first) inside.push(a)
      if (first !== second) {
        const t = (threshold - a[axis]) / (b[axis] - a[axis])
        inside.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
      }
    }
    points = inside
  }
  clip('x', box.left, 1)
  clip('x', box.right, -1)
  clip('y', box.top, 1)
  clip('y', box.bottom, -1)
  return polygonArea(points)
}

function screenRect(box: ScreenRect, x: number, y: number, padding: number): ScreenRect {
  return { left: box.left - x - padding, right: box.right - x + padding,
    top: box.top - y - padding, bottom: box.bottom - y + padding }
}

function chooseCompactShift(regions: ProjectedRegion[], floor: ProjectedRegion, hud: readonly ScreenRect[], view: ScreenRect): ScreenPoint {
  const covered = (region: ProjectedRegion, screen: ScreenRect, blockers: readonly ScreenRect[]): number => {
    const visible = intersectionArea(region, screen) - blockers.reduce((sum, box) => sum + intersectionArea(region, box), 0)
    return Math.max(0, Math.min(1, 1 - visible / region.area))
  }
  if (regions.every(region => covered(region, view, hud) < .005)) return { x: 0, y: 0 }
  const floorVisible = intersectionArea(floor, view)
  const loss = (x: number, y: number) => {
    const distance = Math.hypot(x, y)
    if (distance > 35) return Infinity
    const viewport = screenRect(view, x, y, -2)
    const blockers = hud.map(box => screenRect(box, x, y, 2))
    const cropping = Math.max(0, floorVisible - intersectionArea(floor, screenRect(view, x, y, 0))) / floor.area
    return distance + cropping * 155 + regions.reduce((sum, region) => sum + region.weight * covered(region, viewport, blockers), 0)
  }
  let best = { x: 0, y: 0 }
  let score = loss(0, 0)
  const consider = (x: number, y: number): void => {
    const candidate = loss(x, y)
    if (candidate >= score - .0001) return
    best = { x, y }
    score = candidate
  }
  // Search the nearby pixel offsets first, then refine the best at CSS-pixel precision.
  for (let x = -32; x <= 32; x += 4) {
    for (let y = -32; y <= 32; y += 4) consider(x, y)
  }
  const coarse = best
  for (let x = coarse.x - 4; x <= coarse.x + 4; x++) {
    for (let y = coarse.y - 4; y <= coarse.y + 4; y++) consider(x, y)
  }
  return best
}

export class GameWorld {
  readonly canvas: HTMLCanvasElement
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly camera = new OrthographicCamera(-10, 10, 10, -10, 0.1, 180)
  private readonly fill = new HemisphereLight('#dce8e7', '#685e59', 1.64)
  private readonly sun = new DirectionalLight('#fff1d0', 2.4)
  private readonly loader = new GLTFLoader()
  private readonly resizeObserver: ResizeObserver
  private readonly shadowGeometry = new PlaneGeometry(1, 1)
  private readonly contactShadow = makeShadow()
  private scope?: SceneScope
  private lastContact?: WorldSnapshot['lastContact']
  private contactTime = 0
  private quality: Graphics = 'auto'
  private aspect = 16 / 9
  private overview = false
  private framingArea?: Rectangle
  private dockInset = 0
  private compactShift: ScreenPoint = { x: 0, y: 0 }
  private closed = false

  constructor(private readonly container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.toneMappingExposure = 1.03
    this.renderer.shadowMap.type = PCFShadowMap
    // Camera and HUD changes can reuse the last shadow map until a caster or the light moves.
    this.renderer.shadowMap.autoUpdate = false
    this.scene.matrixAutoUpdate = false
    this.canvas = this.renderer.domElement
    this.canvas.className = 'world-canvas'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.canvas.style.display = 'block'
    this.canvas.style.width = '100%'
    this.canvas.style.height = '100%'
    this.canvas.style.touchAction = 'none'
    this.canvas.addEventListener('webglcontextlost', this.releaseLostGraphics)
    this.canvas.addEventListener('webglcontextrestored', this.invalidateShadows)
    container.append(this.canvas)
    this.scene.background = new Color('#26383b')
    this.scene.add(this.fill, this.sun, this.sun.target)
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.container)
    this.resize()
  }

  get contextLost(): boolean {
    return this.renderer.getContext().isContextLost()
  }

  private invalidateShadows = (): void => {
    this.renderer.shadowMap.needsUpdate = true
  }

  private releaseLostGraphics = (): void => {
    if (this.closed || !this.contextLost) return
    const detached = this.scope ? levelMeshRoots(this.scope).filter((root) => !root.parent) : []
    const { instances, geometries, materials } = meshResources([this.scene, ...detached])
    materials.add(this.contactShadow)
    // Earlier phases can leave reusable glyph textures whose meshes are detached.
    for (const material of this.scope?.marks.glyphMaterials() ?? []) materials.add(material)
    const textures = new Set<Texture>()
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof Texture) textures.add(value)
      }
    }
    for (const value of [this.scene.background, this.scene.environment]) {
      if (value instanceof Texture) textures.add(value)
    }
    // Clear this generation's Three listeners while native deletion is a no-op.
    // CPU geometry, instance attributes and images remain available for restoration.
    for (const target of new Set([this.sun.shadow.map, this.sun.shadow.mapPass])) target?.dispose()
    for (const batch of instances) {
      if (batch.morphTexture) textures.add(batch.morphTexture)
      batch.dispatchEvent({ type: 'dispose' })
    }
    geometries.forEach((geometry) => geometry.dispose())
    materials.forEach((material) => material.dispose())
    textures.forEach((texture) => texture.dispose())
  }

  projectPoint(point: Point, height: number): { x: number; y: number } {
    const projected = new Vector3(point.x, height, point.z).project(this.camera)
    return {
      x: (1 + projected.x) * this.container.clientWidth / 2,
      y: (1 - projected.y) * this.container.clientHeight / 2,
    }
  }

  private resize(): void {
    if (this.closed) return
    const width = Math.max(this.container.clientWidth, 1)
    const height = Math.max(this.container.clientHeight, 1)
    this.aspect = width / height
    this.renderer.setSize(width, height, false)
    this.setQuality(this.quality, false)
    this.frameCamera()
    this.draw()
  }

  setQuality(quality: Graphics, redraw = true): void {
    this.quality = quality
    const dpr = window.devicePixelRatio || 1
    const level = quality === 'auto' ? (dpr > 1.3 ? 'low' : 'medium') : quality
    const density = level === 'low' ? 1 : level === 'medium' ? 1.35 : 1.85
    if (this.renderer.getPixelRatio() !== Math.min(dpr, density)) this.renderer.setPixelRatio(Math.min(dpr, density))
    const needsShadow = level !== 'low'
    const resolution = level === 'high' ? 2048 : 1024
    if (this.sun.shadow.mapSize.width !== resolution) {
      this.sun.shadow.map?.dispose()
      this.sun.shadow.map = null
      this.sun.shadow.mapSize.set(resolution, resolution)
      this.invalidateShadows()
    }
    if (needsShadow && !this.renderer.shadowMap.enabled) this.invalidateShadows()
    this.sun.castShadow = needsShadow
    this.renderer.shadowMap.enabled = needsShadow
    this.contactShadow.opacity = needsShadow ? 0.38 : 0.79
    if (this.scope) this.scope.art.lowShadows.visible = !needsShadow
    if (redraw) this.draw()
  }

  setOverview(overview: boolean): void {
    if (this.overview === overview) return
    this.overview = overview
    this.frameCamera()
    this.draw()
  }

  private frameCamera(): void {
    const scenario = this.scope?.scenario
    const area = this.framingArea
    const bounds = area ?? scenario?.bounds
    const center = area ?? (this.overview ? bounds : scenario?.view?.center ?? bounds)
    const height = this.container.clientHeight || innerHeight
    const inset = this.dockInset ? this.dockInset + 10 : height <= 420 ? 110 : 174
    const reserved = area ? Math.min(.70, inset / height) : 0
    const target = center ? new Vector3(center.x, 0, center.z) : defaultCameraCenter
    this.camera.position.copy(target).addScaledVector(this.overview && !area ? overhead : orbit, 47)
    this.camera.lookAt(target)
    this.camera.updateMatrixWorld()
    let size = area ? 9 : scenario?.view?.size ?? 22
    if (bounds) {
      const yaw = bounds.yaw ?? 0
      const cos = Math.cos(yaw)
      const sin = Math.sin(yaw)
      const max = new Vector3()
      for (const x of [-bounds.width / 2, bounds.width / 2]) {
        for (const z of [-bounds.length / 2, bounds.length / 2]) {
          const point = new Vector3(bounds.x + x * cos + z * sin, 0, bounds.z - x * sin + z * cos)
          point.applyMatrix4(this.camera.matrixWorldInverse)
          max.x = Math.max(Math.abs(point.x), max.x)
          max.y = Math.max(Math.abs(point.y), max.y)
        }
      }
      const fit = Math.max((max.x + 0.42) * 2 / this.aspect, (max.y + 0.38) * 2 / (1 - reserved))
      size = Math.max(size, fit * (area ? 1 : this.overview ? 1.10 : 0.94))
    }
    this.camera.left = -size * this.aspect / 2
    this.camera.right = size * this.aspect / 2
    this.camera.top = size * (1 - reserved) / 2
    this.camera.bottom = this.camera.top - size
    if (!this.overview && !area) this.applyCompactShift()
    this.camera.updateProjectionMatrix()
  }

  private applyCompactShift(): void {
    const { x, y } = this.compactShift
    const dx = x * (this.camera.right - this.camera.left) / Math.max(1, this.container.clientWidth)
    const dy = y * (this.camera.top - this.camera.bottom) / Math.max(1, this.container.clientHeight)
    this.camera.left -= dx
    this.camera.right -= dx
    this.camera.top += dy
    this.camera.bottom += dy
  }

  private frameCompactStart(scenario: Scenario, pose: Pose, phase: number, step: number, hud: readonly ScreenRect[]): ScreenPoint {
    const ground = (zone: Rectangle, weight: number) =>
      projectedRegion(rectangleCorners(zone).map(point => this.projectPoint(point, .04)), weight)
    const regions = vehicleFootprints(scenario.vehicle, pose).map((body, index) => {
      const height = index === 0 ? scenario.vehicle.height : scenario.vehicle.trailer!.height
      const points = rectangleCorners(body).flatMap(point => [this.projectPoint(point, 0), this.projectPoint(point, height)])
      return projectedRegion(points, 19000)
    })
    const goals = scenario.phases[phase].goals.slice(step)
    for (const [index, goal] of goals.entries()) {
      if (goal.kind === 'park') {
        regions.push(ground(goal.zone, 3800))
        if (goal.trailerZone) regions.push(ground(goal.trailerZone, 3800))
        for (const zone of goal.keepClear ?? []) regions.push(ground(zone, 3800))
        continue
      }
      const weight = index === 0 ? 3000 : 240
      if (goal.kind === 'turn' || (goal.kind === 'gate' && goal.method === 'visit')) {
        regions.push(ground(goal.zone, weight))
        continue
      }
      // Include the arrow and gate label on the approach side of the crossing line.
      const yaw = goal.zone.yaw ?? 0
      regions.push(ground({
        ...goal.zone,
        x: goal.zone.x - Math.sin(yaw) * .65,
        z: goal.zone.z - Math.cos(yaw) * .65,
        length: goal.kind === 'entry' || goal.facing === 'reverse' ? 2.1 : 1.62,
      }, weight))
    }
    const view = { left: 0, top: 0, right: this.container.clientWidth, bottom: this.container.clientHeight }
    return chooseCompactShift(regions, ground(scenario.bounds, 0), hud, view)
  }

  private async readModel(scope: SceneScope, key: string): Promise<void> {
    const signal = scope.controller.signal
    const file = await fetchModelFile(key, signal)
    signal.throwIfAborted()
    const gltf = await this.loader.parseAsync(file, `${import.meta.env.BASE_URL}models/`)
    if (signal.aborted) {
      disposeMeshes(gltf.scene)
      signal.throwIfAborted()
    }
    const bounds = new Box3().setFromObject(gltf.scene)
    scope.raw.set(key, { scene: gltf.scene, size: bounds.getSize(new Vector3()), center: bounds.getCenter(new Vector3()) })
  }

  private model(scope: SceneScope, name: string, dimensions: Pick<Obstacle, 'width' | 'length'> & { height: number }, paint?: string): Group {
    const raw = scope.raw.get(name)
    if (!raw) throw new Error(`Missing prepared model ${name}.`)
    const model = raw.scene.clone(true)
    model.position.set(-raw.center.x, -raw.center.y + raw.size.y / 2, -raw.center.z)
    const scaled = new Group()
    scaled.scale.set(dimensions.width / raw.size.x, dimensions.height / raw.size.y, dimensions.length / raw.size.z)
    scaled.add(model)
    const placed = new Group()
    placed.add(scaled)
    model.traverse((child) => {
      if (!(child instanceof Mesh)) return
      child.castShadow = child.receiveShadow = true
      if (paint && child.material instanceof MeshStandardMaterial && child.material.name === 'Paint') {
        const key = `${child.material.uuid}:${paint}`
        let material = scope.decals.get(key)
        if (!material) {
          material = child.material.clone()
          material.color.set(paint)
          scope.decals.set(key, material)
        }
        child.material = material
      }
    })
    return placed
  }

  private bindBrakeLamps(scope: SceneScope, model: Group): void {
    const ownedLenses = new Map<MeshStandardMaterial, MeshStandardMaterial>()
    model.traverse((object) => {
      if (!(object instanceof Mesh) || !(object.material instanceof MeshStandardMaterial) || object.material.name !== 'Tail lens') return
      const original = object.material
      let material = ownedLenses.get(original)
      if (!material) {
        material = original.clone()
        ownedLenses.set(original, material)
        scope.brakeLamps.push({ material, restingLight: material.emissive.clone(), restingIntensity: material.emissiveIntensity })
      }
      object.material = material
    })
  }

  private bindFrontWheels(scope: SceneScope, model: Group): void {
    model.updateWorldMatrix(true, true)
    const pivots: Object3D[] = []
    model.traverse((object) => {
      if (object.name.startsWith('wheel_front') && !(object instanceof Mesh) && object.children.length) pivots.push(object)
    })
    const bounds = new Box3()
    for (const pivot of pivots) {
      bounds.setFromObject(pivot)
      const radius = (bounds.max.y - bounds.min.y) / 2
      if (radius <= 0 || !Number.isFinite(radius)) continue
      const axle = new Group()
      // The GLB node still steers around Y. Its children roll around the local axle.
      for (const child of [...pivot.children]) axle.add(child)
      pivot.add(axle)
      scope.frontWheels.push({ pivot, axle, radius })
    }
  }

  private animateVehicle(scope: SceneScope, snapshot: WorldSnapshot): void {
    const { pose, steering = 0, braking = false } = snapshot
    const previous = scope.wheelPose
    const dx = pose.x - previous.x
    const dz = pose.z - previous.z
    const turn = pose.yaw - previous.yaw
    const heading = previous.yaw + Math.atan2(Math.sin(turn), Math.cos(turn)) / 2
    const distance = dx * Math.sin(heading) + dz * Math.cos(heading)
    // A restart or a large replay seek changes pose without simulating the intervening motion.
    const jumped = snapshot.discontinuous || dx * dx + dz * dz > 1.4 ** 2
    for (const { axle, pivot, radius } of scope.frontWheels) {
      if (pivot.rotation.y !== steering || (jumped && axle.rotation.x !== 0)) this.invalidateShadows()
      pivot.rotation.y = steering
      axle.rotation.x = jumped ? 0 : (axle.rotation.x + distance / radius) % (2 * Math.PI)
    }
    previous.x = pose.x
    previous.z = pose.z
    previous.yaw = pose.yaw
    if (scope.braking === braking) return
    scope.braking = braking
    for (const { material, restingLight, restingIntensity } of scope.brakeLamps) {
      if (braking) material.emissive.set('#ff311d')
      else material.emissive.copy(restingLight)
      material.emissiveIntensity = braking ? 1.3 : restingIntensity
    }
  }

  private addContactShadow(parent: Group, width: number, length: number): void {
    const shadow = new Mesh(this.shadowGeometry, this.contactShadow)
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.014
    shadow.scale.set(width * 1.72, length * 1.4, 1)
    parent.add(shadow)
  }

  private prop(scope: SceneScope, obstacle: Obstacle): Group {
    const file = propModel(obstacle)
    if (!file) return scope.art.buildProp(obstacle)
    const worldObject = inZone(obstacle)
    const height = obstacle.height ?? (obstacle.style === 'car' ? 1.49 : obstacle.style === 'suv' ? 1.86 : 2.89)
    const model = this.model(scope, file, { ...obstacle, height }, obstacle.color ?? '#a8aa9c')
    model.position.y = obstacle.base ?? 0
    worldObject.add(model)
    this.addContactShadow(worldObject, obstacle.width, obstacle.length)
    scope.art.batch(worldObject)
    return worldObject
  }

  private fitLight(scope: SceneScope): void {
    const { bounds } = scope.scenario
    const palette = scope.art.palette
    this.scene.background = new Color(palette.surround)
    this.fill.color.set(palette.sky)
    this.sun.color.set(palette.light)
    this.sun.intensity = palette.sun
    this.sun.position.set(bounds.x + sunOffset.x, sunOffset.y, bounds.z + sunOffset.z)
    this.sun.target.position.set(bounds.x, 0, bounds.z)
    this.sun.target.updateMatrixWorld()
    const span = Math.max(bounds.width, bounds.length) * 0.71 + 4.3
    const shadowCamera = this.sun.shadow.camera
    shadowCamera.left = shadowCamera.bottom = -span
    shadowCamera.right = shadowCamera.top = span
    shadowCamera.near = 0.25
    shadowCamera.far = 75
    shadowCamera.updateProjectionMatrix()
    this.sun.shadow.bias = -0.00033
    this.sun.shadow.normalBias = 0.043
    this.sun.shadow.radius = 2.6
    this.sun.shadow.intensity = 0.84
    this.invalidateShadows()
  }

  async load(scenario: Scenario, options: WorldLoadOptions = {}): Promise<void> {
    if (this.closed) throw new Error('The 3D view has been disposed.')
    this.clear()
    const controller = new AbortController()
    const root = new Group()
    root.matrixAutoUpdate = false
    const scope: SceneScope = {
      controller, root, art: new SceneArt(scenario, root), marks: new Marks(), scenario,
      raw: new Map(), objects: new Map(), decals: new Map(), frontWheels: [], wheelPose: { ...scenario.spawn },
      brakeLamps: [], braking: false, phase: -1,
    }
    this.scope = scope
    const abort = () => controller.abort(options.signal?.reason)
    options.signal?.addEventListener('abort', abort, { once: true })
    if (options.signal?.aborted) abort()
    const report = (value: number) => {
      if (!controller.signal.aborted) options.onProgress?.(value)
    }
    try {
      controller.signal.throwIfAborted()
      const bodyFile = modelFile(scenario.mode, scenario.vehicle.model)
      const trailerFile = scenario.vehicle.trailer && modelFile('trailer', scenario.vehicle.trailer.model)
      const decorations = scope.art.trees()
      const treeFile = decorations.length ? (scenario.theme === 'alpine' ? 'tree-evergreen' : 'tree-broadleaf') : undefined
      const objects = [...scenario.obstacles, ...scenario.scenery ?? [], ...scenario.phases.flatMap((stage) => stage.add ?? [])]
      const needed = new Set<string>([bodyFile])
      if (trailerFile) needed.add(trailerFile)
      if (treeFile) needed.add(treeFile)
      for (const obstacle of objects) {
        const file = propModel(obstacle)
        if (file) needed.add(file)
      }
      report(0.08)
      let loaded = 0
      await Promise.all(Array.from(needed, async (name) => {
        await this.readModel(scope, name)
        report(0.1 + 0.67 * ++loaded / needed.size)
      }))
      controller.signal.throwIfAborted()
      for (const obstacle of objects) {
        const prop = this.prop(scope, obstacle)
        scope.objects.set(obstacle, prop)
      }
      scope.art.buildStage(scope.objects.values())
      for (const obstacle of scenario.scenery ?? []) {
        scope.art.decorations.add(scope.objects.get(obstacle)!)
        scope.objects.delete(obstacle)
      }
      const relocatable = new Set(scenario.phases.flatMap((stage) => stage.remove ?? []))
      const field = new Group()
      root.add(field)
      for (const obstacle of scenario.obstacles) {
        if (relocatable.has(obstacle.id)) continue
        field.add(scope.objects.get(obstacle)!)
        scope.objects.delete(obstacle)
      }
      scope.art.batch(field)
      scope.art.batch(scope.art.surfaces)
      if (treeFile) {
        for (const tree of decorations) {
          const raw = scope.raw.get(treeFile)!
          const dimensions = {
            width: raw.size.x * tree.width, length: raw.size.z * tree.length, height: raw.size.y * tree.width,
          }
          const position = scope.art.placeTree(tree, dimensions.width, dimensions.length)
          if (!position) continue
          const object = this.model(scope, treeFile, dimensions)
          object.position.set(position.x, -0.014, position.z)
          object.rotation.y = tree.yaw ?? 0
          scope.art.decorations.add(object)
        }
      }
      scope.art.batch(scope.art.decorations)
      // Phase changes swap visibility by attaching props. Their local transforms stay fixed.
      for (const staticGroup of [field, scope.art.surfaces, scope.art.decorations, scope.art.lowShadows, ...scope.objects.values()]) {
        staticGroup.traverse((object) => {
          object.updateMatrix()
          object.matrixAutoUpdate = false
        })
      }
      scope.body = this.model(scope, bodyFile, scenario.vehicle, scenario.vehicle.color)
      this.bindFrontWheels(scope, scope.body)
      this.bindBrakeLamps(scope, scope.body)
      this.addContactShadow(scope.body, scenario.vehicle.width, scenario.vehicle.length)
      root.add(scope.body)
      if (trailerFile && scenario.vehicle.trailer) {
        const trailer = scenario.vehicle.trailer
        scope.trailer = this.model(scope, trailerFile, trailer, trailer.color)
        this.bindBrakeLamps(scope, scope.trailer)
        this.addContactShadow(scope.trailer, trailer.width, trailer.length)
        const reach = Math.max(trailer.centerFromHitch - trailer.length / 2 + 0.30, 0.3)
        scope.hitch = scope.art.box(scope.trailer, 0, 0.46, trailer.length / 2 + reach / 2 - 0.19, 0.29, 0.16, reach, scope.art.surface('#545450', 0.64))
        root.add(scope.trailer)
      }
      root.add(scope.marks.model)
      this.scene.add(root)
      this.fitLight(scope)
      this.setQuality(this.quality, false)
      this.frameCamera()
      this.render({ pose: scenario.spawn, step: 0, phase: 0 })
      report(1)
    } catch (error) {
      if (this.scope === scope) this.clear()
      throw error
    } finally {
      options.signal?.removeEventListener('abort', abort)
    }
  }

  private setPhase(scope: SceneScope, phase: number): void {
    if (scope.phase === phase) return
    scope.phase = phase
    this.invalidateShadows()
    const active = new Set(scope.scenario.obstacles)
    for (const stage of scope.scenario.phases.slice(0, phase + 1)) {
      if (stage.remove?.length) {
        for (const obstacle of active) {
          if (stage.remove.includes(obstacle.id)) active.delete(obstacle)
        }
      }
      stage.add?.forEach((obstacle) => active.add(obstacle))
    }
    for (const [obstacle, group] of scope.objects) {
      if (active.has(obstacle)) scope.root.add(group)
      else group.removeFromParent()
    }
  }

  render(snapshot: WorldSnapshot, assists: WorldAssists = {}): void {
    const scope = this.scope
    if (!scope?.body) return
    const overview = assists.overview ?? this.overview
    const dockInset = assists.dockInset ?? 0
    const { pose } = snapshot
    const phase = MathUtils.clamp(snapshot.phase ?? 0, 0, scope.scenario.phases.length - 1)
    if (overview !== this.overview || assists.framingArea !== this.framingArea || dockInset !== this.dockInset || assists.compactHud) {
      this.overview = overview
      this.framingArea = assists.framingArea
      this.dockInset = dockInset
      if (assists.compactHud) this.compactShift = { x: 0, y: 0 }
      this.frameCamera()
      if (assists.compactHud?.length && !overview && !this.framingArea) {
        this.compactShift = this.frameCompactStart(scope.scenario, pose, phase, snapshot.step ?? 0, assists.compactHud)
        this.applyCompactShift()
        this.camera.updateProjectionMatrix()
      }
    }
    this.setPhase(scope, phase)
    if (scope.body.position.x !== pose.x || scope.body.position.z !== pose.z || scope.body.rotation.y !== pose.yaw) {
      this.invalidateShadows()
    }
    scope.body.position.set(pose.x, 0, pose.z)
    scope.body.rotation.y = pose.yaw
    this.animateVehicle(scope, snapshot)
    if (scope.trailer) {
      const trailer = vehicleFootprints(scope.scenario.vehicle, pose)[1]
      if (scope.trailer.position.x !== trailer.x || scope.trailer.position.z !== trailer.z || scope.trailer.rotation.y !== trailer.yaw) {
        this.invalidateShadows()
      }
      scope.trailer.position.set(trailer.x, 0, trailer.z)
      scope.trailer.rotation.y = trailer.yaw
    }
    scope.marks.contrast(!!assists.highContrast)
    scope.marks.showGoals(scope.scenario.phases[phase].goals, snapshot.step ?? 0)
    scope.marks.showFocus(assists.focus)
    scope.marks.showRoute(assists.route, scope.scenario.vehicle)
    const path = assists.path?.some((sample) => !sample.bodies)
      ? assists.path.map((sample) => sample.bodies ? sample : { ...sample, bodies: vehicleFootprints(scope.scenario.vehicle, sample.pose) })
      : assists.path
    scope.marks.showPath(path)
    if (snapshot.lastContact !== this.lastContact) {
      this.lastContact = snapshot.lastContact
      this.contactTime = performance.now()
    }
    const hit = this.lastContact && performance.now() < this.contactTime + 1500 ? this.lastContact : undefined
    scope.marks.showContact(assists.contact ?? (hit && 'point' in hit ? hit.point : hit))
    scope.marks.showBayIssue(assists.bayIssue)
    this.draw()
  }

  private draw(): void {
    if (this.closed) return
    this.renderer.render(this.scene, this.camera)
  }

  clear(): void {
    const scope = this.scope
    if (scope) {
      this.scope = undefined
      scope.controller.abort()
      scope.root.removeFromParent()
      this.shadowGeometry.dispose()
      disposeMeshes(...levelMeshRoots(scope))
      scope.decals.forEach((material) => material.dispose())
      scope.art.dispose()
      scope.marks.dispose()
      scope.raw.clear()
      this.renderer.renderLists.dispose()
    }
    this.lastContact = undefined
    this.overview = false
    this.framingArea = undefined
    this.dockInset = 0
    this.compactShift = { x: 0, y: 0 }
    this.scene.background = new Color('#26383b')
    this.frameCamera()
    this.draw()
  }

  dispose(): void {
    if (this.closed) return
    this.canvas.removeEventListener('webglcontextlost', this.releaseLostGraphics)
    this.canvas.removeEventListener('webglcontextrestored', this.invalidateShadows)
    this.clear()
    this.closed = true
    this.resizeObserver.disconnect()
    this.contactShadow.map?.dispose()
    this.contactShadow.dispose()
    this.shadowGeometry.dispose()
    this.sun.shadow.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
