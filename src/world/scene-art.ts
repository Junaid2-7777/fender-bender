import {
  BoxGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry, ExtrudeGeometry, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace,
  type Material, type Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Obstacle, Rectangle, Scenario, Theme } from '../scenario-types'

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
  coast: { surround: '#234553', ground: '#52747e', shoulder: '#cbb49b', plinth: '#294552', trim: '#528d88', roof: '#a85843', plants: '#58754b', light: '#fff2cd', sky: '#d9f0f1', sun: 2.8 },
  market: { surround: '#4a4640', ground: '#526a70', shoulder: '#cba889', plinth: '#3d3e3a', trim: '#aa785d', roof: '#a55343', plants: '#708344', light: '#ffe0a8', sky: '#d8e4df', sun: 2.65 },
  city: { surround: '#273f48', ground: '#425f6e', shoulder: '#b6b5a5', plinth: '#293b46', trim: '#638e90', roof: '#4b626f', plants: '#5a824b', light: '#ffe4bf', sky: '#dbeaf6', sun: 2.7 },
  garden: { surround: '#284840', ground: '#5b706b', shoulder: '#c4aa8b', plinth: '#324237', trim: '#7c9461', roof: '#9e7550', plants: '#628c4b', light: '#fff0c1', sky: '#e1eccf', sun: 2.7 },
  industry: { surround: '#334956', ground: '#516e78', shoulder: '#adb3ad', plinth: '#2b4350', trim: '#65968d', roof: '#648878', plants: '#66784e', light: '#ffe7b8', sky: '#d9ebf1', sun: 2.65 },
  night: { surround: '#222a45', ground: '#435b77', shoulder: '#8d91a4', plinth: '#30354a', trim: '#9181a0', roof: '#645c79', plants: '#4d6765', light: '#ffcd91', sky: '#abbff8', sun: 2.1 },
  alpine: { surround: '#325450', ground: '#526b6b', shoulder: '#c1b696', plinth: '#2a4844', trim: '#78956e', roof: '#936847', plants: '#4c8158', light: '#fff4ca', sky: '#dcf2f6', sun: 2.7 },
  garage: { surround: '#2d4553', ground: '#657d8a', shoulder: '#aab7bc', plinth: '#2e4653', trim: '#5697a0', roof: '#6d8f9c', plants: '#5d826c', light: '#deeaff', sky: '#deebf5', sun: 2.4 },
}

const solidBox = new BoxGeometry(1, 1, 1)
const postCylinder = new CylinderGeometry(0.5, 0.5, 1, 10)
const capCylinder = new CylinderGeometry(0.5, 0.5, 1, 10)
const coneGeometry = new CylinderGeometry(0.06, 0.5, 1, 12)
const roundGlow = new CircleGeometry(1, 40)
const dome = new SphereGeometry(1, 24, 7, 0, Math.PI * 2, 0, Math.PI / 2)
const signGeometry = new PlaneGeometry(1, 1)
const roofProfile = new Shape()
roofProfile.moveTo(-0.5, 0)
roofProfile.lineTo(0, 1)
roofProfile.lineTo(0.5, 0)
roofProfile.closePath()
const roofGeometry = new ExtrudeGeometry(roofProfile, { depth: 1, bevelEnabled: false })
roofGeometry.translate(0, 0, -0.5)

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

function groundGrain(color: string, seed: number, width: number, length: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')!
  context.fillStyle = color
  context.fillRect(0, 0, 256, 256)
  const random = seededRandom(seed)
  for (let index = 0; index < 6100; index++) {
    context.fillStyle = random() < 0.46 ? `rgba(29,36,34,${0.025 + random() * 0.075})` : `rgba(243,242,223,${0.02 + random() * 0.075})`
    context.fillRect(random() * 256, random() * 256, random() * 2.5 + 0.45, random() * 2.1 + 0.35)
  }
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.wrapS = map.wrapT = RepeatWrapping
  map.repeat.set(width / 5, length / 5)
  return map
}

export class SceneArt {
  readonly palette: Palette
  readonly decorations = new Group()
  readonly surfaces = new Group()
  private readonly materials = new Map<string, Material>()
  private readonly owned = new Set<CanvasTexture>()
  private readonly random: () => number

  constructor(readonly scenario: Scenario, readonly root: Group) {
    const original = palettes[scenario.theme]
    this.palette = {
      ...original,
      ground: `#${new Color(original.ground).multiplyScalar(0.94 + (scenario.seed % 13) * 0.009).getHexString()}`,
    }
    this.random = seededRandom(scenario.seed)
    root.add(this.surfaces, this.decorations)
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
    const map = groundGrain(this.palette.ground, this.scenario.seed, width, length)
    this.owned.add(map)
    const pavement = new MeshStandardMaterial({ map, roughness: 0.95 })
    this.materials.set('pavement', pavement)
    const ground = new Mesh(new PlaneGeometry(width, length), pavement)
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    parent.add(ground)
  }

  buildStage(): void {
    const { bounds, theme } = this.scenario
    const { width, length } = bounds
    const stage = inZone(bounds)
    this.surfaces.add(stage)
    const extra = theme === 'coast' ? 10 : 7
    this.box(stage, 0, -0.98, 0, width + extra + 0.75, 1.15, length + 7.15, this.surface(this.palette.plinth), false)
    this.box(stage, 0, -0.41, 0, width + extra, 0.76, length + 6.4, this.surface(this.palette.shoulder), false)
    this.styleGround(stage, width + 0.22, length + 0.22)
    this.box(stage, 0, -0.185, 0, width + 0.07, 0.30, length + 0.07, this.surface(this.palette.ground), false)
    const edge = this.surface(this.palette.trim)
    const edgePaint = this.flat('#d5d1b3', 0.78)
    for (const side of [-1, 1]) {
      this.box(stage, side * (width / 2 + 0.27), -0.045, 0, 0.43, 0.20, length + 0.38, edge, false)
      this.box(stage, 0, -0.045, side * (length / 2 + 0.27), width + 0.07, 0.20, 0.43, edge, false)
      this.ground(stage, side * (width / 2 - 0.09), 0.010, 0, 0.10, length - 0.12, edgePaint)
      this.ground(stage, 0, 0.010, side * (length / 2 - 0.09), width - 0.12, 0.10, edgePaint)
    }
    const dressing = inZone(bounds)
    this.decorations.add(dressing)
    const seams = this.surface(new Color(this.palette.shoulder).multiplyScalar(0.75).getStyle())
    for (let z = -length / 2 - 2.2; z < length / 2 + 3; z += 2.12) {
      for (const side of [-1, 1]) this.box(dressing, side * (width / 2 + 1.75), -0.023, z, 2.76, 0.012, 0.035, seams, false)
    }
    if (theme === 'coast') this.harbor(dressing, width, length)
    if (theme === 'garage' || theme === 'industry') this.perimeterBarrier(dressing, width, length)
    if (theme === 'garden' || theme === 'alpine') this.gardenEdge(dressing, width, length)
    this.streetDetails(dressing, width, length)
    this.addLamps(dressing, width, length)
  }

  private harbor(parent: Group, width: number, length: number): void {
    const pier = this.surface('#7e6f5b')
    const water = this.surface('#3f6e75', 0.54)
    this.box(parent, -width / 2 - 4.0, -0.071, 0, 2.18, 0.11, length + 6.1, water, false)
    this.box(parent, -width / 2 - 2.87, -0.025, 0, 0.32, 0.14, length + 6.15, pier, false)
    for (let z = -length / 2 - 2; z < length / 2 + 2; z += 2.65) {
      this.post(parent, -width / 2 - 2.90, z, 0.19, 0.61, pier)
      if (this.random() > 0.26) {
        const wave = this.flat('#a9c3b9', 0.28)
        const ripple = this.ground(parent, -width / 2 - 3.56 - this.random() * 1.25, -0.010, z, 0.035, 0.47 + this.random() * 0.62, wave)
        ripple.name = 'Batchable ground marks'
      }
    }
  }

  private perimeterBarrier(parent: Group, width: number, length: number): void {
    const cement = this.surface(this.palette.trim)
    const rail = this.surface('#c6af77', 0.57)
    this.box(parent, width / 2 + 2.9, 0.17, 0, 0.33, 0.43, length + 3.5, cement)
    this.box(parent, width / 2 + 2.9, 0.94, 0, 0.077, 0.077, length + 3.5, rail)
    for (let z = -length / 2 - 1.5; z < length / 2 + 1.5; z += 2.75) {
      this.box(parent, width / 2 + 2.9, 0.62, z, 0.09, 0.64, 0.09, rail)
    }
  }

  private gardenEdge(parent: Group, width: number, length: number): void {
    const turf = this.surface(this.palette.plants)
    const stone = this.surface(this.palette.trim)
    for (const side of [-1, 1]) {
      this.box(parent, side * (width / 2 + 2.3), 0.16, -length / 7, 1.45, 0.39, length * 0.52, turf)
      this.box(parent, side * (width / 2 + 1.56), 0.12, -length / 7, 0.25, 0.31, length * 0.52, stone)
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
      for (const z of [-length * 0.27, length * 0.16]) {
        const drainX = side * (width / 2 - 0.27)
        for (let rib = 0; rib < 5; rib++) {
          const drain = this.ground(parent, drainX, 0.014, z - 0.15 + rib * 0.075, 0.25, 0.024, seam)
          drain.name = 'Batchable ground marks'
        }
        if (utility) {
          for (let strip = -1; strip <= 1; strip++) this.box(parent, x + strip * 0.28, 0.045, z, 0.21, 0.12, 1.12, timber)
          this.box(parent, x, 0.29, z, 0.75, 0.44, 0.99, trim)
          this.box(parent, x, 0.52, z, 0.77, 0.04, 1.02, ivory)
        } else {
          this.box(parent, x, 0.16, z - 0.8, 0.56, 0.37, 0.69, clay)
          this.box(parent, x, 0.37, z - 0.8, 0.50, 0.16, 0.59, leaf)
          this.box(parent, x, 0.28, z + 0.35, 0.55, 0.095, 1.22, timber)
          this.box(parent, x + side * 0.24, 0.47, z + 0.35, 0.083, 0.31, 1.22, timber)
          for (const end of [-0.42, 0.42]) this.box(parent, x, 0.11, z + 0.35 + end, 0.26, 0.25, 0.12, bronze)
        }
      }
    }
  }

  private addLamps(parent: Group, width: number, length: number): void {
    const dark = this.surface(this.palette.plinth, 0.66)
    const lamp = this.flat('#fff0c7', 0.92)
    for (const [x, z] of [[-width / 2 - 1.0, -length * 0.41], [width / 2 + 1.03, length * 0.37]]) {
      this.post(parent, x, z, 0.13, 3.1, dark)
      this.box(parent, x, 3.02, z, 0.32, 0.14, 0.66, dark)
      this.box(parent, x, 2.94, z, 0.28, 0.046, 0.47, lamp, false)
      if (this.scenario.theme === 'night') {
        const glow = new Mesh(roundGlow, this.flat('#ffe6a5', 0.12))
        glow.rotation.x = -Math.PI / 2
        glow.position.set(x, 0.019, z)
        glow.scale.setScalar(2.25)
        parent.add(glow)
      }
    }
  }

  trees(): Rectangle[] {
    if (this.scenario.theme === 'garage' || this.scenario.theme === 'industry') return []
    const bounds = this.scenario.bounds
    const rotation = bounds.yaw ?? 0
    const count = this.scenario.theme === 'garden' || this.scenario.theme === 'alpine' ? 9 : 4
    return Array.from({ length: count }, (_, index) => {
      const x = (index % 2 === 0 ? 1 : -1) * (bounds.width / 2 + 2.45 + this.random() * 0.68)
      const z = (index / (count - 1) - 0.5) * (bounds.length + 2.3) + (this.random() - 0.5) * 1.1
      const size = 0.61 + this.random() * 0.30
      return {
        x: bounds.x + x * Math.cos(rotation) + z * Math.sin(rotation),
        z: bounds.z - x * Math.sin(rotation) + z * Math.cos(rotation),
        width: size, length: size, yaw: this.random() * Math.PI * 2,
      }
    })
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
    if (style === 'building') {
      this.building(group, obstacle, height)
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
      label.rotation.set(-Math.PI / 2, 0, Math.PI)
      label.scale.set(Math.min(width * 0.82, 5.7), 1.30, 1)
      group.add(label)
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
    this.box(group, 0, base + height / 2, 0, width, height, length, material)
    const cap = Math.min(height * 0.28, 0.11)
    this.box(group, 0, base + height - cap / 2 + 0.001, 0, width, cap, length, light)
    if (style === 'planter' || style === 'island') {
      this.box(group, 0, base + height + 0.026, 0, width * 0.87, 0.05, length * 0.80, this.surface(this.palette.plants))
    }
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

  private pitchedRoof(group: Group, width: number, length: number, height: number, material: Material): void {
    const roof = new Mesh(roofGeometry, material)
    const rise = this.scenario.theme === 'garden' ? 0.90 : 0.77
    roof.scale.set(width + 0.25, rise, length + 0.25)
    roof.position.y = height + 0.14
    roof.castShadow = roof.receiveShadow = true
    group.add(roof)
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
