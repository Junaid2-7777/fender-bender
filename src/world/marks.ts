import {
  BoxGeometry, CanvasTexture, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, RingGeometry, SRGBColorSpace,
} from 'three'
import type { Goal, Point, Rectangle } from '../scenario-types'
import { inZone } from './scene-art'

const flatGeometry = new BoxGeometry(1, 1, 1)
const glyphGeometry = new PlaneGeometry(1, 1)
const issueGeometry = new RingGeometry(0.26, 0.38, 20)

function line(parent: Group, x: number, z: number, width: number, depth: number, y: number, material: MeshBasicMaterial): Mesh {
  const mesh = new Mesh(flatGeometry, material)
  mesh.position.set(x, y, z)
  mesh.scale.set(width, 0.001, depth)
  parent.add(mesh)
  return mesh
}

function frame(group: Group, width: number, length: number, thickness: number, altitude: number, material: MeshBasicMaterial): void {
  for (const side of [-1, 1]) {
    line(group, side * (width / 2 - thickness / 2), 0, thickness, length, altitude, material)
    line(group, 0, side * (length / 2 - thickness / 2), width, thickness, altitude, material)
  }
}

function bracket(group: Group, width: number, length: number, size: number, material: MeshBasicMaterial): void {
  const thickness = .115
  const horizontal = Math.min(width * .34, size)
  const vertical = Math.min(length * .34, size)
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      line(group, x * (width - horizontal) / 2, z * (length - thickness) / 2, horizontal, thickness, .058, material)
      line(group, x * (width - thickness) / 2, z * (length - vertical) / 2, thickness, vertical, .058, material)
    }
  }
}

function connect(parent: Group, from: Point, to: Point, material: MeshBasicMaterial): void {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const length = Math.hypot(dx, dz)
  if (length < .002) return
  const dash = line(parent, (from.x + to.x) / 2, (from.z + to.z) / 2, .05, length + .01, .047, material)
  dash.rotation.y = Math.atan2(dx, dz)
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

export class Marks {
  readonly model = new Group()
  private readonly goals = new Group()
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
  private readonly hitInk = markerInk('#fa9a7f')
  private readonly hitBacking = markerInk('#252024')
  private readonly glyphs = new Map<string, MeshBasicMaterial>()
  private goalSet?: readonly Goal[]
  private current = -1
  private assistPath?: readonly { bodies?: readonly Rectangle[] }[]
  private assistFocus?: Rectangle

  constructor() {
    this.model.add(this.goals, this.path, this.focus, this.hit, this.issue)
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
    this.goalInk.color.set(high ? '#e7fff2' : '#a9e5cb')
    this.paper.color.set(high ? '#ffe451' : '#f4d78b')
    this.focusInk.color.set(high ? '#ffdb58' : '#f3d799')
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
    frame(group, width, length, 0.109, 0.029, ink)
    const heading = new Group()
    heading.rotation.y = (yaw ?? zone.yaw ?? 0) - (zone.yaw ?? 0)
    group.add(heading)
    this.glyph(heading, type, 0, Math.min(length * 0.23, 1.75), 0.72, 0.86)
    this.arrow(heading, -Math.min(length * 0.32, 1.5), 0.94, ink)
  }

  private reserved(zone: Rectangle): void {
    const group = inZone(zone)
    this.goals.add(group)
    frame(group, zone.width, zone.length, 0.086, 0.033, this.stripe)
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
      if (goal.kind === 'gate' && goal.method === 'visit') {
        frame(group, width, length, 0.12, 0.028, ink)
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
    bracket(group, zone.width, zone.length, .72, this.focusInk)
    batchLines(group)
    this.focus.add(group)
  }

  showPath(sweep?: readonly { bodies?: readonly Rectangle[] }[]): void {
    if (this.assistPath === sweep) return
    this.assistPath = sweep
    clearInstances(this.path)
    if (!sweep || sweep.length < 2) return
    const tail = sweep.length - 1
    const stride = Math.max(1, Math.floor(tail / 12))
    const previewSteps = new Set([Math.max(1, Math.round(tail / 2)), tail])
    const railSteps = Array.from({ length: Math.floor(tail / stride) }, (_, index) => (index + 1) * stride)
    if (railSteps.at(-1) !== tail) railSteps.push(tail)
    let previous = sweep[0].bodies
    for (const index of railSteps) {
      const bodies = sweep[index].bodies
      bodies?.forEach((body, bodyIndex) => {
        const old = previous?.[bodyIndex]
        if (old) for (const side of [-1, 1]) connect(this.path, flank(old, side), flank(body, side), this.pathInk)
      })
      previous = bodies
    }
    for (const index of previewSteps) {
      sweep[index]?.bodies?.forEach(body => {
        const group = inZone(body)
        if (index === tail) bracket(group, body.width, body.length, .48, this.traceInk)
        else frame(group, body.width, body.length, .055, .049, this.ghostInk)
        this.path.add(group)
      })
    }
    batchLines(this.path)
  }

  showContact(point?: Point): void {
    this.hit.visible = !!point
    if (point) this.hit.position.set(point.x, 0, point.z)
  }

  showBayIssue(point?: Point): void {
    this.issue.visible = !!point
    if (point) this.issue.position.set(point.x, 0.05, point.z)
  }

  dispose(): void {
    clearInstances(this.goals)
    clearInstances(this.path)
    for (const group of this.focus.children) if (group instanceof Group) clearInstances(group)
    for (const material of this.glyphs.values()) {
      material.map?.dispose()
      material.dispose()
    }
    for (const material of [this.goalInk, this.paper, this.weakGoal, this.wash, this.stripe, this.focusInk, this.traceInk, this.pathInk, this.ghostInk, this.hitInk, this.hitBacking, this.issue.material]) material.dispose()
  }
}
