// Run with Node 22+ and Chrome/Chromium. With no IDs, captures the entire campaign.
// Set CHROME_PATH if the browser is installed outside the usual locations.
// Example: node tools/render-job-previews.mjs C01-A S01-A T01-A
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const destination = join(root, 'public', 'art', 'jobs')
const width = 360
const height = 203
const route = '/__job-preview'

const carAndSuv = JSON.parse(readFileSync(join(root, 'tests', 'fixtures', 'car-suv-keyboard-witnesses.json'), 'utf8'))
const truck = Object.fromEntries(Array.from(
  readFileSync(join(root, 'tests', 'fixtures', 'keyboard-routes.ts'), 'utf8').matchAll(/'(T\d\d-[ABC])': '([^']+)'/g),
  ([, id, witness]) => [id, witness],
))

const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Fender Bender job previews</title>
<style>html,body,#scene{margin:0;width:100%;height:100%;overflow:hidden;background:#26383b}</style>
<div id="scene"></div>
<script type="module">
import { campaignScenarios, loadScenario } from '/src/campaign/index.ts'
import { DrivingSimulation, rectangleCorners, vehicleFootprints } from '/src/simulation.ts'
import { GameWorld } from '/src/world/game-world.ts'
import { cameraOffset } from '/src/world/scene-art.ts'

const carAndSuv = ${JSON.stringify(carAndSuv)}
const truck = ${JSON.stringify(truck)}
const world = new GameWorld(document.querySelector('#scene'))
world.setQuality('high', false)
const truckHolds = [156, 79, 46]
const steering = { L: 'left', R: 'right', l: 'left', r: 'right' }

function advance(sim, input, duration, fixed) {
  if (fixed) {
    for (let frame = 0; frame < duration && !sim.complete; frame++) sim.step(input)
  } else sim.step(input, duration)
}

function frames(sc) {
  const sim = new DrivingSimulation(sc)
  const poses = [{ ...sim.pose }]
  const moves = sc.mode === 'truck' ? truck[sc.id].split(' ') : carAndSuv[sc.id].join('').split('')
  for (const code of moves) {
    const isTruck = sc.mode === 'truck'
    const truckMove = isTruck ? code.charCodeAt(1) - 97 : -1
    const left = isTruck ? truckMove >= 6 : steering[code] === 'left'
    const right = isTruck ? truckMove >= 3 && truckMove < 6 : steering[code] === 'right'
    const forward = isTruck ? code[0] === 'F' : /[FLR]/.test(code)
    const input = { forward, reverse: !forward, left, right, precision: true }
    const duration = isTruck ? truckHolds[truckMove % 3] : sc.mode === 'car' ? 0.99903 : 1.09087
    const halfway = isTruck ? Math.floor(duration / 2) : duration / 2
    advance(sim, { left, right, brake: !isTruck }, isTruck ? 39 : 0.6, isTruck)
    advance(sim, input, halfway, isTruck)
    if (sim.phaseIndex === 0) poses.push({ ...sim.pose })
    advance(sim, input, duration - halfway, isTruck)
    advance(sim, { left, right, brake: true }, isTruck ? 7 : 0.1, isTruck)
    if (sim.phaseIndex !== 0 || sim.complete) break
    poses.push({ ...sim.pose })
  }
  return poses
}

function shot(sc) {
  const goals = sc.phases[0].goals
  const step = sc.family === 'T10' ? 1 : 0
  const goal = goals[step]
  if (sc.family === 'C08' || sc.family === 'S02') return { pose: sc.spawn, goal, step }
  const poses = frames(sc)
  const zNear = sc.mode === 'truck' ? 8 : 2.8
  const bearing = goal.yaw ?? goal.zone.yaw ?? 0
  const approach = {
    x: goal.zone.x - Math.sin(bearing) * zNear,
    z: goal.zone.z - Math.cos(bearing) * zNear,
  }
  if (goal.kind === 'park') {
    // A staging pose near the mouth shows both the vehicle shape and the bay.
    approach.x = goal.zone.x * 0.72 + sc.spawn.x * 0.28
    approach.z = goal.zone.z * 0.72 + sc.spawn.z * 0.28
  }
  const distance = ({ x, z }) => Math.hypot(x - approach.x, z - approach.z)
  const pose = poses.reduce((best, candidate) => distance(candidate) < distance(best) ? candidate : best)
  return { pose, goal, step }
}

function frame(sc, pose, goal) {
  // Use the gameplay lens and a tighter art crop. This tool has its own viewport.
  const camera = world.camera
  const parts = vehicleFootprints(sc.vehicle, pose)
  const hero = parts.reduce((center, body) => ({ x: center.x + body.x / parts.length, z: center.z + body.z / parts.length }), { x: 0, z: 0 })
  const visibleGoal = { ...goal.zone, width: Math.min(goal.zone.width, 10), length: Math.min(goal.zone.length, 13) }
  const target = camera.position.clone().set(hero.x * 0.7 + visibleGoal.x * 0.3, 0, hero.z * 0.7 + visibleGoal.z * 0.3)
  const orbit = camera.position.clone().set(cameraOffset.x, cameraOffset.y, cameraOffset.z).normalize()
  camera.position.copy(target).addScaledVector(orbit, 47)
  camera.lookAt(target)
  camera.updateMatrixWorld()
  const aspect = ${width} / ${height}
  let vertical = sc.mode === 'truck' ? 18.8 : sc.mode === 'suv' ? 13.7 : 12.4
  const sample = camera.position.clone()
  const context = sc.obstacles.filter(o => o.style === 'car' || o.style === 'suv' || o.style === 'truck')
    .sort((a,b) => Math.hypot(a.x-target.x,a.z-target.z) - Math.hypot(b.x-target.x,b.z-target.z))
    .slice(0, 2).filter(o => Math.hypot(o.x-target.x,o.z-target.z) < (sc.mode === 'truck' ? 11 : 7))
  for (const region of [...parts, visibleGoal, ...context]) {
    for (const { x, z } of rectangleCorners(region)) {
      sample.set(x, 0, z).applyMatrix4(camera.matrixWorldInverse)
      vertical = Math.max(vertical, 2 * Math.abs(sample.x) / aspect + 3, 2 * Math.abs(sample.y) + 4)
    }
  }
  camera.left = -vertical * aspect / 2
  camera.right = vertical * aspect / 2
  camera.top = vertical / 2
  camera.bottom = -vertical / 2
  camera.updateProjectionMatrix()
}

window.identifiers = campaignScenarios.map(({id}) => id)
window.renderJob = async (id) => {
  const scenario = await loadScenario(id)
  const { pose, goal, step } = shot(scenario)
  await world.load(scenario)
  await new Promise(requestAnimationFrame)
  frame(scenario, pose, goal)
  world.render({ pose, phase: 0, step })
  await new Promise(requestAnimationFrame)
  return id
}
</script></html>`

function chromeExecutable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const installed = [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium',
  ].find(existsSync)
  if (!installed) throw new Error('Set CHROME_PATH to an installed Chrome or Chromium executable.')
  return installed
}

async function openCdp(profile, browser) {
  const portFile = join(profile, 'DevToolsActivePort')
  for (let attempt = 0; attempt < 100 && !existsSync(portFile); attempt++) {
    if (browser.exitCode !== null) throw new Error('Chrome exited before opening its debugging port.')
    await sleep(100)
  }
  const [port] = readFileSync(portFile, 'utf8').split(/\r?\n/)
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((response) => response.json())
  const page = targets.find((target) => target.type === 'page')
  const socket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((accept, reject) => {
    socket.addEventListener('open', accept, { once: true })
    socket.addEventListener('error', reject, { once: true })
  })
  let serial = 0
  const pending = new Map()
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    const request = pending.get(message.id)
    if (!request) return
    clearTimeout(request.timer)
    pending.delete(message.id)
    if (message.error) request.reject(new Error(message.error.message))
    else request.accept(message.result)
  })
  return {
    socket,
    send(method, params = {}) {
      const id = ++serial
      return new Promise((accept, reject) => {
        const timer = setTimeout(() => {
          pending.delete(id)
          reject(new Error(`Chrome did not answer ${method}.`))
        }, 45_000)
        pending.set(id, { timer, accept, reject })
        socket.send(JSON.stringify({ id, method, params }))
      })
    },
  }
}

const vite = await createServer({
  root,
  server: { host: '127.0.0.1', port: 0, hmr: false, watch: null },
  plugins: [{
    name: 'job-preview-authoring',
    configureServer(server) {
      server.middlewares.use(route, async (_request, response, next) => {
        try {
          response.setHeader('Content-Type', 'text/html; charset=utf-8')
          response.end(await server.transformIndexHtml(route, html))
        } catch (error) {
          next(error)
        }
      })
    },
  }],
})
const tempRoot = resolve(tmpdir())
const profile = mkdtempSync(join(tempRoot, 'fender-bender-previews-'))
let browser
let cdp
try {
  await vite.listen()
  const url = vite.resolvedUrls.local[0]
  browser = spawn(chromeExecutable(), [
    '--headless=new', '--no-first-run', '--disable-background-networking', '--no-default-browser-check',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
  ], { windowsHide: true, stdio: 'ignore' })
  cdp = await openCdp(profile, browser)
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: false })
  await cdp.send('Page.navigate', { url: new URL(route, url).href })
  const evaluate = async (expression) => {
    const result = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
    return result.result.value
  }
  let all
  for (let attempt = 0; attempt < 200 && !all; attempt++) {
    all = await evaluate('window.identifiers')
    if (!all) await sleep(100)
  }
  if (!all) throw new Error('The preview page failed to load the campaign.')
  const selected = process.argv.slice(2).map((id) => id.toUpperCase())
  for (const id of selected) if (!all.includes(id)) throw new Error(`Unknown job ${id}.`)
  mkdirSync(destination, { recursive: true })
  for (const id of selected.length ? selected : all) {
    await evaluate(`window.renderJob(${JSON.stringify(id)})`)
    const frame = await cdp.send('Page.captureScreenshot', {
      format: 'webp', quality: 84, fromSurface: true, clip: { x: 0, y: 0, width, height, scale: 0.5 },
    })
    const bytes = Buffer.from(frame.data, 'base64')
    const name = `${id.toLowerCase()}.webp`
    writeFileSync(join(destination, name), bytes)
    console.log(`${name}  ${bytes.length.toLocaleString()} bytes`)
  }
} finally {
  cdp?.socket.close()
  browser?.kill()
  await vite.close()
  if (dirname(profile) === tempRoot && basename(profile).startsWith('fender-bender-previews-')) {
    await sleep(160)
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 150 }) } catch { /* Chrome may still release files on Windows. */ }
  }
}
