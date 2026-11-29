import {
  BoxGeometry, CanvasTexture, DynamicDrawUsage, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OrthographicCamera,
  PlaneGeometry, Quaternion, RingGeometry, Sprite, SpriteMaterial, SRGBColorSpace, Vector2, Vector3,
} from 'three'
import { guidingEdge, type GuidedMove } from '../guided-navigation'
import type { Goal, GuidedSegment, GuidedSteering, Point, Rectangle, VehicleSpec } from '../scenario-types'
import { inZone } from './scene-art'

const flatGeometry = new BoxGeometry(1, 1, 1)
const glyphGeometry = new PlaneGeometry(1, 1)
const issueGeometry = new RingGeometry(0.26, 0.38, 20)
const up = new Vector3(0, 1, 0)
const railTarget = 12
const maxRailSteps = railTarget * 2 - 1 // The longest stride-1 forecast uses all of these.
const routeColor = '#ffd269'
const steeringStickerAnchor = .68
const steeringStickerSize = { width: 256, height: 112 }
const steeringLabels: Record<GuidedSteering, { symbol: string; caption: string }> = {
  left: { symbol: '←', caption: 'LEFT' },
  right: { symbol: '→', caption: 'RIGHT' },
  center: { symbol: '⊙', caption: 'CENTER' },
}

type Stroke = (x: number, z: number, width: number, depth: number, y: number, yaw?: number) => void

function line(parent: Group, x: number, z: number, width: number, depth: number, y: number, material: MeshBasicMaterial): Mesh {
  const mesh = new Mesh(flatGeometry, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(width, 0.001, depth)
  parent.add(mesh)
  return mesh
}

function groupStroke(group: Group, material: MeshBasicMaterial): Stroke {
  return (x, z, width, depth, y) => { line(group, x, z, width, depth, y, material) }
}

function frame(width: number, length: number, thickness: number, altitude: number, stroke: Stroke): void {
  for (const side of [-1, 1]) {
    stroke(side * (width / 2 - thickness / 2), 0, thickness, length, altitude)
    stroke(0, side * (length / 2 - thickness / 2), width, thickness, altitude)
  }
}

function dashedFrame(width: number, length: number, stroke: Stroke): void {
  const across = Math.max(2, Math.ceil(width / .9))
  const along = Math.max(2, Math.ceil(length / .9))
  for (const side of [-1, 1]) {
    for (let index = 0; index < across; index++) {
      stroke((index + .5) * width / across - width / 2, side * length / 2, width / across * .56, .12, .035)
    }
    for (let index = 0; index < along; index++) {
      stroke(side * width / 2, (index + .5) * length / along - length / 2, .12, length / along * .56, .035)
    }
  }
}

function bracket(width: number, length: number, size: number, stroke: Stroke): void {
  const thickness = .115
  const horizontal = Math.min(width * .34, size)
  const vertical = Math.min(length * .34, size)
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      stroke(x * (width - horizontal) / 2, z * (length - thickness) / 2, horizontal, thickness, .058)
      stroke(x * (width - thickness) / 2, z * (length - vertical) / 2, thickness, vertical, .058)
    }
  }
}

function connect(from: Point, to: Point, stroke: Stroke): void {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const length = Math.hypot(dx, dz)
  if (length < .002) return
  stroke((from.x + to.x) / 2, (from.z + to.z) / 2, .05, length + .01, .047, Math.atan2(dx, dz))
}

function flank(body: Rectangle, side: number): Point {
  const yaw = body.yaw ?? 0
  const offset = body.width / 2 * side
  return { x: body.x + Math.cos(yaw) * offset, z: body.z - Math.sin(yaw) * offset }
}

function flat(color: string, opacity = 1): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, opacity, transparent: opacity !== 1, depthWrite: opacity === 1, toneMapped: false })
}

function markerInk(color: string): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, toneMapped: false })
}

function steeringSticker(action: GuidedSteering): SpriteMaterial {
  const { symbol, caption } = steeringLabels[action]
  const canvas = document.createElement('canvas')
  canvas.width = steeringStickerSize.width
  canvas.height = steeringStickerSize.height
  const context = canvas.getContext('2d')!
  context.beginPath()
  context.roundRect(6, 6, 244, 77, 12)
  context.fillStyle = '#0a151b'
  context.fill()
  context.strokeStyle = routeColor
  context.lineWidth = 4
  context.stroke()

  context.fillStyle = routeColor
  const anchor = canvas.width * steeringStickerAnchor
  context.beginPath()
  context.moveTo(anchor - 12, 83)
  context.lineTo(anchor + 12, 83)
  context.lineTo(anchor, 111)
  context.fill()

  context.textBaseline = 'middle'
  context.font = 'bold 43px Arial, sans-serif'
  const captionWidth = context.measureText(caption).width
  const symbolWidth = 40
  const start = (canvas.width - captionWidth - symbolWidth) / 2
  context.fillText(caption, start + symbolWidth, 47)
  context.font = 'bold 36px Arial, sans-serif'
  context.textAlign = 'center'
  context.fillText(symbol, start + 15, 45)

  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  return new SpriteMaterial({ map, depthTest: false, depthWrite: false, toneMapped: false })
}

function clearInstances(group: Group): void {
  for (const child of group.children) {
    if (child instanceof InstancedMesh) child.dispose()
  }
  group.clear()
}

function batchLines(group: Group): void {
  group.updateWorldMatrix(true, true)
  const batches = new Map<MeshBasicMaterial, Mesh[]>()
  group.traverse((object) => {
    if (!(object instanceof Mesh) || object.geometry !== flatGeometry || !(object.material instanceof MeshBasicMaterial)) return
    const group = batches.get(object.material)
    if (group) group.push(object)
    else batches.set(object.material, [object])
  })
  const inverse = group.matrixWorld.clone().invert()
  const matrix = new Matrix4()
  for (const [material, lines] of batches) {
    if (lines.length < 2) continue
    const batch = new InstancedMesh(flatGeometry, material, lines.length)
    lines.forEach((line, index) => {
      batch.setMatrixAt(index, matrix.multiplyMatrices(inverse, line.matrixWorld))
      line.removeFromParent()
    })
    group.add(batch)
  }
}

class PathStrokes {
  private mesh?: InstancedMesh
  private readonly matrix = new Matrix4()
  private readonly zone = new Matrix4()
  private readonly position = new Vector3()
  private readonly rotation = new Quaternion()
  private readonly scale = new Vector3()

  constructor(private readonly group: Group, private readonly material: MeshBasicMaterial) {}

  begin(capacity: number): void {
    let mesh = this.mesh
    if (!mesh || mesh.instanceMatrix.count < capacity) {
      this.dispose()
      mesh = new InstancedMesh(flatGeometry, this.material, capacity)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      this.group.add(mesh)
      this.mesh = mesh
    }
    mesh.count = 0
    this.zone.identity()
  }

  setZone(body: Rectangle): void {
    this.rotation.setFromAxisAngle(up, body.yaw ?? 0)
    this.zone.makeRotationFromQuaternion(this.rotation).setPosition(body.x, 0, body.z)
  }

  readonly stroke: Stroke = (x, z, width, depth, y, yaw = 0) => {
    const mesh = this.mesh!
    this.position.set(x, y, z)
    this.rotation.setFromAxisAngle(up, yaw)
    this.scale.set(width, .001, depth)
    this.matrix.compose(this.position, this.rotation, this.scale).premultiply(this.zone)
    mesh.setMatrixAt(mesh.count++, this.matrix)
  }

  finish(): void {
    const mesh = this.mesh!
    mesh.visible = mesh.count > 0
    if (!mesh.visible) return
    mesh.instanceMatrix.clearUpdateRanges()
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * mesh.instanceMatrix.itemSize)
    mesh.instanceMatrix.needsUpdate = true
    // Preserve culling and transparent depth sorting as the forecast moves.
    mesh.computeBoundingSphere()
  }

  dispose(): void {
    this.mesh?.removeFromParent()
    this.mesh?.dispose()
    this.mesh = undefined
  }
}

export class Marks {
  readonly model = new Group()
  private readonly goals = new Group()
  private readonly route = new Group()
  private readonly path = new Group()
  private readonly focus = new Group()
  private readonly hit = new Group()
  private readonly issue = new Mesh(issueGeometry, markerInk('#f2d28a'))
  private readonly goalInk = flat('#a9e5cb')
  private readonly paper = flat('#f4d78b')
  private readonly weakGoal = flat('#d7d8c0', 0.47)
  private readonly wash = flat('#8ed8b6', 0.12)
  private readonly stripe = flat('#eac787', 0.68)
  private readonly focusInk = flat('#f3d799', 0.91)
  private readonly traceInk = flat('#b1efc9', 0.65)
  private readonly pathInk = flat('#b0ddc6', 0.40)
  private readonly ghostInk = flat('#b0ddc6', 0.19)
  private readonly pathRails = new PathStrokes(this.path, this.pathInk)
  private readonly pathGhost = new PathStrokes(this.path, this.ghostInk)
  private readonly pathEnd = new PathStrokes(this.path, this.traceInk)
  private readonly routeInk = flat(routeColor)
  private readonly routeShadow = flat('#26312b')
  private readonly routePaint = new PathStrokes(this.route, this.routeInk)
  private readonly routeBacking = new PathStrokes(this.route, this.routeShadow)
  private readonly hitInk = markerInk('#fa9a7f')
  private readonly hitBacking = markerInk('#252024')
  private readonly glyphs = new Map<string, MeshBasicMaterial>()
  private readonly steeringStickers = new Map<GuidedSteering, SpriteMaterial>()
  private steeringSign?: Sprite
  private goalSet?: readonly Goal[]
  private current = -1
  private highContrast = false
  private assistPath?: readonly { bodies?: readonly Rectangle[] }[]
  private assistFocus?: Rectangle
  private routeSegment?: GuidedSegment
  private routeFrom = -1
  private routeNextSteering?: GuidedMove['nextSteering']

  constructor() {
    this.model.add(this.goals, this.route, this.path, this.focus, this.hit, this.issue)
    this.route.visible = false
    this.path.visible = false
    this.hit.renderOrder = 3
    this.issue.renderOrder = 2
    this.issue.rotation.x = -Math.PI / 2
    for (const sign of [-1, 1]) {
      const edge = line(this.hit, 0, 0, 1.24, 0.29, 0.07, this.hitBacking)
      edge.rotation.y = sign * Math.PI / 4
      const stroke = line(this.hit, 0, 0, 1.10, 0.15, 0.07, this.hitInk)
      stroke.rotation.y = sign * Math.PI / 4
      stroke.renderOrder = 1
    }
    this.hit.visible = false
    this.issue.visible = false
  }

  contrast(high: boolean): void {
    if (this.highContrast === high) return
    this.highContrast = high
    this.goalInk.color.set(high ? '#e7fff2' : '#a9e5cb')
    this.paper.color.set(high ? '#ffe451' : '#f4d78b')
    this.focusInk.color.set(high ? '#ffdb58' : '#f3d799')
    this.routeInk.color.set(high ? '#fff37a' : routeColor)
    this.routeShadow.color.set(high ? '#101713' : '#26312b')
    this.traceInk.opacity = high ? 0.89 : 0.65
    this.pathInk.opacity = high ? .66 : .40
    this.weakGoal.opacity = high ? 0.67 : 0.47
    this.issue.material.color.set(high ? '#ffe451' : '#f2d28a')
  }

  private glyph(parent: Group, text: string, x: number, z: number, width: number, depth: number): void {
    let material = this.glyphs.get(text)
    if (!material) {
      const canvas = document.createElement('canvas')
      canvas.width = text.length > 1 ? 256 : 128
      canvas.height = 128
      const context = canvas.getContext('2d')!
      context.translate(canvas.width / 2, 64)
      context.rotate(Math.PI)
      context.font = `750 ${text.length === 1 ? 91 : 84}px "Arial Narrow", sans-serif`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillStyle = '#e9ecd6'
      context.fillText(text, 0, 5)
      const map = new CanvasTexture(canvas)
      map.colorSpace = SRGBColorSpace
      material = new MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
      this.glyphs.set(text, material)
    }
    const mesh = new Mesh(glyphGeometry, material)
    mesh.position.set(x, 0.037, z)
    mesh.rotation.x = -Math.PI / 2
    mesh.scale.set(width, depth, 1)
    parent.add(mesh)
  }

  private arrow(group: Group, z: number, height: number, ink: MeshBasicMaterial): void {
    line(group, 0, z - height * 0.1, 0.077, height * 0.67, 0.037, ink)
    for (const side of [-1, 1]) {
      const wing = line(group, side * height * 0.15, z + height * 0.12, 0.077, height * 0.43, 0.037, ink)
      wing.rotation.y = -side * Math.PI / 4
    }
  }

  private parking(zone: Rectangle, active: boolean, type: string, yaw?: number): void {
    const group = inZone(zone)
    this.goals.add(group)
    const { width, length } = zone
    if (active) line(group, 0, 0, width, length, 0.023, this.wash)
    const ink = active ? this.goalInk : this.weakGoal
    frame(width, length, 0.109, 0.029, groupStroke(group, ink))
    const heading = new Group()
    heading.rotation.y = (yaw ?? zone.yaw ?? 0) - (zone.yaw ?? 0)
    group.add(heading)
    this.glyph(heading, type, 0, Math.min(length * 0.23, 1.75), 0.72, 0.86)
    this.arrow(heading, -Math.min(length * 0.32, 1.5), 0.94, ink)
  }

  private reserved(zone: Rectangle): void {
    const group = inZone(zone)
    this.goals.add(group)
    frame(zone.width, zone.length, 0.086, 0.033, groupStroke(group, this.stripe))
    for (let z = -zone.length / 2 + 0.30; z <= zone.length / 2 - 0.30; z += 0.29) {
      const hatch = line(group, 0, z, Math.max(zone.width - 0.13, 0.12), 0.047, 0.032, this.stripe)
      hatch.rotation.y = 0.22
    }
  }

  showGoals(goals: readonly Goal[], live: number): void {
    if (goals === this.goalSet && this.current === live) return
    this.goalSet = goals
    this.current = live
    clearInstances(this.goals)
    goals.forEach((goal, index) => {
      if (index < live) return
      const active = index === live
      if (goal.kind === 'turn' && !active) return
      if (goal.kind === 'park') {
        this.parking(goal.zone, active, goal.trailerZone ? '1' : 'P', goal.yaw)
        if (goal.trailerZone) this.parking(goal.trailerZone, active, '2', goal.trailerYaw)
        goal.keepClear?.forEach((zone) => this.reserved(zone))
        return
      }
      const { width, length } = goal.zone
      const group = inZone(goal.zone)
      this.goals.add(group)
      const ink = active ? this.paper : this.weakGoal
      if (goal.kind === 'turn') {
        dashedFrame(width, length, groupStroke(group, ink))
        const direction = new Group()
        direction.rotation.y = goal.yaw - (goal.zone.yaw ?? 0)
        group.add(direction)
        this.arrow(direction, 0, 1.2, ink)
      } else if (goal.kind === 'gate' && goal.method === 'visit') {
        frame(width, length, 0.12, 0.028, groupStroke(group, ink))
        if (active) line(group, 0, 0, width, length, 0.023, this.wash)
      } else {
        const segments = Math.max(3, Math.min(Math.floor(width * 2), 25))
        for (let stripe = 0; stripe !== segments; stripe++) {
          line(group, (stripe + 0.5) * width / segments - width / 2, 0, width / segments * 0.61, 0.144, 0.028, ink)
        }
        for (const side of [-1, 1]) line(group, side * (width / 2 - 0.084), 0, 0.168, 0.54, 0.029, ink)
        this.arrow(group, -0.64, 0.76, ink)
        if (goal.kind === 'entry' || goal.facing === 'reverse') {
          this.glyph(group, goal.facing === 'reverse' ? 'REV' : 'FWD', 0, -1.42, 1.36, 0.7)
        }
      }
      if (goals.length > 1) this.glyph(group, String(index + 1), width / 2 - 0.42, -0.64, 0.65, 0.65)
    })
    batchLines(this.goals)
  }

  showFocus(zone?: Rectangle): void {
    if (this.assistFocus === zone) return
    this.assistFocus = zone
    for (const group of this.focus.children) if (group instanceof Group) clearInstances(group)
    this.focus.clear()
    if (!zone) return
    const group = inZone(zone)
    bracket(zone.width, zone.length, .72, groupStroke(group, this.focusInk))
    batchLines(group)
    this.focus.add(group)
  }

  showRoute(move: GuidedMove | undefined, vehicle: VehicleSpec): void {
    this.route.visible = !!move
    if (!move || (this.routeSegment === move.segment && this.routeFrom === move.from && this.routeNextSteering === move.nextSteering)) return
    this.routeSegment = move.segment
    this.routeFrom = move.from
    this.routeNextSteering = move.nextSteering
    const { points, direction } = move.segment
    const capacity = points.length * 2 + 1
    this.routeBacking.begin(capacity)
    this.routePaint.begin(capacity)

    const paint = (x: number, z: number, width: number, depth: number, yaw: number) => {
      this.routeBacking.stroke(x, z, width + .12, depth + .09, .061, yaw)
      this.routePaint.stroke(x, z, width, depth, .066, yaw)
    }
    const start = Math.max(0, move.from - 1)
    let previous = guidingEdge(points[start], vehicle, direction)
    let distance = 0
    if (this.steeringSign) this.steeringSign.visible = false
    for (let index = start + 1; index < points.length && distance < 14; index++) {
      const point = guidingEdge(points[index], vehicle, direction)
      const dx = point.x - previous.x
      const dz = point.z - previous.z
      const length = Math.hypot(dx, dz)
      if (length > .015) {
        const yaw = Math.atan2(dx, dz)
        if (index === points.length - 1 && move.stopAtEnd) {
          paint(point.x, point.z, 1.05, .18, yaw)
        } else if (index % 4 === 2) {
          for (const side of [-1, 1]) {
            const wing = yaw + side * .67
            paint(point.x - Math.sin(wing) * .2, point.z - Math.cos(wing) * .2, .12, .43, wing)
          }
        } else {
          paint(previous.x + dx / 2, previous.z + dz / 2, .145, length * .57, yaw)
        }
      }
      if (move.nextSteering?.at === index) {
        paint(point.x, point.z, .34, .34, Math.PI / 4)
        this.showSteeringSign(point, move.nextSteering.action)
      }
      distance += length
      previous = point
    }
    this.routeBacking.finish()
    this.routePaint.finish()
  }

  private showSteeringSign(point: Point, action: GuidedSteering): void {
    let sticker = this.steeringStickers.get(action)
    if (!sticker) {
      sticker = steeringSticker(action)
      this.steeringStickers.set(action, sticker)
    }
    let sign = this.steeringSign
    if (!sign) {
      const marker = new Sprite(sticker)
      // Favor the open side of the board beside the right-hand coach panel.
      marker.center.set(steeringStickerAnchor, 0)
      marker.renderOrder = 1
      marker.frustumCulled = false
      const viewport = new Vector2()
      // Keep the lettering readable at gameplay and overview zoom levels.
      marker.onBeforeRender = (renderer, _scene, camera) => {
        if (!(camera instanceof OrthographicCamera)) return
        const worldUnitsPerPixel = (camera.top - camera.bottom) / (camera.zoom * renderer.getSize(viewport).y)
        const width = 62 * worldUnitsPerPixel
        marker.scale.set(width, width * steeringStickerSize.height / steeringStickerSize.width, 1)
        marker.updateMatrixWorld()
      }
      this.route.add(marker)
      this.steeringSign = marker
      sign = marker
    }
    sign.material = sticker
    sign.position.set(point.x, .09, point.z)
    sign.visible = true
  }

  showPath(sweep?: readonly { bodies?: readonly Rectangle[] }[]): void {
    if (this.assistPath === sweep) return
    this.assistPath = sweep
    this.path.visible = !!sweep && sweep.length > 1
    if (!sweep || !this.path.visible) return
    const tail = sweep.length - 1
    const stride = Math.max(1, Math.floor(tail / railTarget))
    const previewSteps = new Set([Math.max(1, Math.round(tail / 2)), tail])
    const railSteps = Array.from({ length: Math.floor(tail / stride) }, (_, index) => (index + 1) * stride)
    if (railSteps.at(-1) !== tail) railSteps.push(tail)
    // A normal forecast describes one body or a cab and trailer.
    const parts = sweep.reduce((max, { bodies }) => Math.max(max, bodies?.length ?? 0), 2)
    this.pathRails.begin(maxRailSteps * parts * 2)
    this.pathGhost.begin(parts * 4)
    this.pathEnd.begin(parts * 8)
    let previous = sweep[0].bodies
    for (const index of railSteps) {
      const bodies = sweep[index].bodies
      bodies?.forEach((body, bodyIndex) => {
        const old = previous?.[bodyIndex]
        if (old) for (const side of [-1, 1]) connect(flank(old, side), flank(body, side), this.pathRails.stroke)
      })
      previous = bodies
    }
    for (const index of previewSteps) {
      sweep[index]?.bodies?.forEach(body => {
        const batch = index === tail ? this.pathEnd : this.pathGhost
        batch.setZone(body)
        if (index === tail) bracket(body.width, body.length, .48, batch.stroke)
        else frame(body.width, body.length, .055, .049, batch.stroke)
      })
    }
    this.pathRails.finish()
    this.pathGhost.finish()
    this.pathEnd.finish()
  }

  showContact(point?: Point): void {
    this.hit.visible = !!point
    if (point) this.hit.position.set(point.x, 0, point.z)
  }

  showBayIssue(point?: Point): void {
    this.issue.visible = !!point
    if (point) this.issue.position.set(point.x, 0.05, point.z)
  }

  *glyphMaterials(): Iterable<MeshBasicMaterial | SpriteMaterial> {
    yield* this.glyphs.values()
    yield* this.steeringStickers.values()
  }

  dispose(): void {
    clearInstances(this.goals)
    this.assistPath = undefined
    this.pathRails.dispose()
    this.pathGhost.dispose()
    this.pathEnd.dispose()
    this.routePaint.dispose()
    this.routeBacking.dispose()
    for (const group of this.focus.children) if (group instanceof Group) clearInstances(group)
    for (const material of this.glyphMaterials()) {
      material.map?.dispose()
      material.dispose()
    }
    for (const material of [this.goalInk, this.paper, this.weakGoal, this.wash, this.stripe, this.focusInk, this.traceInk, this.pathInk, this.ghostInk, this.routeInk, this.routeShadow, this.hitInk, this.hitBacking, this.issue.material]) material.dispose()
  }
}
