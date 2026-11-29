import {
  BoxGeometry, CanvasTexture, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace,
} from 'three'
import type { Goal, Point, Rectangle } from '../scenario-types'
import { inZone } from './scene-art'

const flatGeometry = new BoxGeometry(1, 1, 1)
const glyphGeometry = new PlaneGeometry(1, 1)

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

function flat(color: string, opacity = 1): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, opacity, transparent: opacity !== 1, depthWrite: opacity === 1, toneMapped: false })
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
  private readonly goalInk = flat('#a9e5cb')
  private readonly paper = flat('#f4d78b')
  private readonly weakGoal = flat('#d7d8c0', 0.47)
  private readonly wash = flat('#8ed8b6', 0.12)
  private readonly stripe = flat('#eac787', 0.68)
  private readonly focusInk = flat('#f3d799', 0.91)
  private readonly traceInk = flat('#b1efc9', 0.65)
  private readonly pathInk = flat('#b0ddc6', 0.22)
  private readonly hitInk = flat('#fa9a7f')
  private readonly glyphs = new Map<string, MeshBasicMaterial>()
  private goalSet?: readonly Goal[]
  private current = -1
  private assistPath?: readonly { bodies?: readonly Rectangle[] }[]
  private assistFocus?: Rectangle

  constructor() {
    this.model.add(this.goals, this.path, this.focus, this.hit)
    for (const sign of [-1, 1]) {
      const stroke = line(this.hit, 0, 0, 1.05, 0.13, 0.065, this.hitInk)
      stroke.rotation.y = sign * Math.PI / 4
    }
    this.hit.visible = false
  }

  contrast(high: boolean): void {
    this.goalInk.color.set(high ? '#e7fff2' : '#a9e5cb')
    this.paper.color.set(high ? '#ffe451' : '#f4d78b')
    this.focusInk.color.set(high ? '#ffdb58' : '#f3d799')
    this.traceInk.opacity = high ? 0.89 : 0.65
    this.weakGoal.opacity = high ? 0.67 : 0.47
  }

  private glyph(parent: Group, text: string, x: number, z: number, width: number, depth: number): void {
    let material = this.glyphs.get(text)
    if (!material) {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = 128
      const context = canvas.getContext('2d')!
      context.translate(64, 64)
      context.rotate(Math.PI)
      context.font = `750 ${text.length === 1 ? 91 : 68}px sans-serif`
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
        this.arrow(group, -0.64, 0.76, ink)
      }
      if (goals.length > 1) this.glyph(group, String(index + 1), width / 2 - 0.42, -0.64, 0.65, 0.65)
    })
    batchLines(this.goals)
  }

  showFocus(zone?: Rectangle): void {
    if (this.assistFocus === zone) return
    this.assistFocus = zone
    this.focus.clear()
    if (!zone) return
    const group = inZone(zone)
    frame(group, zone.width, zone.length, 0.208, 0.058, this.focusInk)
    this.focus.add(group)
  }

  showPath(sweep?: readonly { bodies?: readonly Rectangle[] }[]): void {
    if (this.assistPath === sweep) return
    this.assistPath = sweep
    clearInstances(this.path)
    if (!sweep?.length) return
    const stride = Math.max(1, Math.ceil((sweep.length - 1) / 6))
    for (let index = stride; index < sweep.length; index += stride) {
      sweep[index].bodies?.forEach((body) => {
        const group = inZone(body)
        frame(group, body.width, body.length, 0.079, 0.049, index >= sweep.length - stride ? this.traceInk : this.pathInk)
        this.path.add(group)
      })
    }
    batchLines(this.path)
  }

  showContact(point?: Point): void {
    this.hit.visible = !!point
    if (point) this.hit.position.set(point.x, 0, point.z)
  }

  dispose(): void {
    clearInstances(this.goals)
    clearInstances(this.path)
    for (const material of this.glyphs.values()) {
      material.map?.dispose()
      material.dispose()
    }
    for (const material of [this.goalInk, this.paper, this.weakGoal, this.wash, this.stripe, this.focusInk, this.traceInk, this.pathInk, this.hitInk]) material.dispose()
  }
}
