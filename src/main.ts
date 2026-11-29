import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource-variable/dm-sans'
import './styles.css'
import { campaignFamilies, findScenarioMeta, loadScenario } from './campaign'
import { GameAudio } from './audio'
import { actionLabels, defaultKeys, displayKey, readSave, writeSave } from './settings'
import type { Action, Settings } from './settings'
import type { GameSession } from './game-session'
import type { Graphics, ScenarioMeta, VehicleClass } from './scenario-types'
import { assistanceInfo, bindings, button, classInfo, gameScreen, garage, home, lockReason, options, safe } from './screens'

type Overlay = 'options' | 'bindings' | 'credits' | 'confirm' | 'game' | ''
type Confirmation = 'restart' | 'leave' | 'reset' | 'checkpoint'

const app = document.querySelector<HTMLElement>('#app')!
const page = document.createElement('div')
const dialog = document.createElement('dialog')
dialog.className = 'dialog'
dialog.setAttribute('aria-labelledby', 'dialog-title')
app.append(page, dialog)

const save = readSave()
const audio = new GameAudio(save.settings)
let storageAvailable = writeSave(save)
let view: 'home' | 'garage' | 'game' = 'home'
let overlay: Overlay = ''
let confirmation: Confirmation | undefined
let waitingForKey: Action | undefined
let activeClass = save.lastClass || 'car'
let activeFamily = findScenarioMeta(save.lastLevel || '')?.family ?? ''
let familyScroll = 0
let game: GameSession | undefined
let loadAttempt: AbortController | undefined
let gameError = ''
let currentMeta: ScenarioMeta | undefined
let focusBeforeDialog: HTMLElement | null = null

const touch = matchMedia('(any-pointer: coarse)')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

function persist(): void {
  storageAvailable = writeSave(save)
}

function applySettings(): void {
  const root = document.documentElement
  const values = save.settings
  root.classList.toggle('touch-input', touch.matches || navigator.maxTouchPoints > 0)
  root.classList.toggle('swap-thumbs', values.swapThumbs)
  root.classList.toggle('large-text', values.largeText)
  root.classList.toggle('high-contrast', values.highContrast)
  root.classList.toggle('reduced-motion', values.reducedMotion || reducedMotion.matches)
  audio.update(values)
  game?.refreshSettings(values)
}

function familiesFor(mode: VehicleClass) {
  return campaignFamilies.filter(family => family.mode === mode)
}

function exitGame(): void {
  loadAttempt?.abort()
  loadAttempt = undefined
  game?.dispose()
  game = undefined
  currentMeta = undefined
  gameError = ''
}

function renderHome(focus = false): void {
  exitGame()
  closeDialog(false)
  view = 'home'
  page.innerHTML = home(save)
  window.scrollTo(0, 0)
  if (focus) document.getElementById('play-button')?.focus()
}

function renderGarage(note = '', focus?: string): void {
  const wasGame = view === 'game'
  const currentList = page.querySelector<HTMLElement>('.family-list')
  if (currentList) familyScroll = currentList.scrollTop
  const validFamilies = familiesFor(activeClass)
  if (!validFamilies.some(item => item.id === activeFamily)) {
    activeFamily = validFamilies[0].id
    familyScroll = 0
  }
  if (wasGame) exitGame()
  closeDialog(false)
  view = 'garage'
  page.innerHTML = garage(activeClass, activeFamily, campaignFamilies, save, note)
  const list = page.querySelector<HTMLElement>('.family-list')!
  list.scrollTop = familyScroll
  if (focus) {
    page.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true })
  } else if (wasGame) {
    list.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus()
  } else {
    document.getElementById('garage-back')?.focus()
  }
}

function dialogContent(kind: Overlay, content: string, focusSelector = 'button'): void {
  if (!dialog.open) focusBeforeDialog = document.activeElement as HTMLElement | null
  dialog.classList.remove('dialog--replay')
  overlay = kind
  dialog.innerHTML = content
  if (!dialog.open) dialog.showModal()
  dialog.querySelector<HTMLElement>(focusSelector)?.focus()
}

function closeDialog(restoreFocus = true): void {
  overlay = ''
  waitingForKey = undefined
  if (dialog.open) dialog.close()
  if (restoreFocus && focusBeforeDialog?.isConnected) focusBeforeDialog.focus()
  focusBeforeDialog = null
}

function panel(label: string, title: string, content: string, actions: string): string {
  return `<p class="modal-tag">${label}</p><h2 id="dialog-title">${safe(title)}</h2>${content}<div class="dialog-actions">${actions}</div>`
}

function showOptions(): void {
  if (game?.state === 'driving') game.pause()
  dialogContent('options', options(save.settings, storageAvailable))
}

function afterOptions(): void {
  if (view === 'game') showGameDialog()
  else closeDialog()
}

function showCredits(): void {
  dialogContent('credits', panel('Fender Bender', 'Credits',
    '<p>Built by Junaid.</p><p>Original Blender vehicle models, miniature streets, and synthesized game audio. Title art generated with OpenAI ImageGen.</p><p>Made with Three.js and Vite. Typeset in Barlow Condensed and DM Sans.</p><p><a href="https://github.com/Junaid2-7777/fender-bender" target="_blank" rel="noopener">View the source on GitHub ↗</a></p>',
    button('close', 'Back to menu', { primary: true })))
}

function showConfirm(action: Confirmation): void {
  confirmation = action
  const reset = action === 'reset'
  const name = { restart: 'Restart this job?', leave: 'Leave this job?', reset: 'Reset campaign progress?', checkpoint: 'Restart this checkpoint?' }[action]
  const detail = reset
    ? 'This clears completions and clean-run records on this device. Your options stay saved.'
    : action === 'checkpoint'
      ? 'Return to the latest checkpoint. Contacts from this attempt stay on the record.'
      : 'The current attempt will be discarded. Completed jobs stay saved.'
  dialogContent('confirm', panel('Confirm', name, `<p>${detail}</p>`,
    button('cancel-confirm', 'Cancel') + button('confirm', reset ? 'Reset progress' : action === 'leave' ? 'Leave job' : 'Restart', { primary: true })))
}

function loadDialog(meta: ScenarioMeta): void {
  dialogContent('game', panel(assistanceInfo[meta.assistance].title, meta.place,
    `<p>${safe(meta.objective)}</p><progress class="loading-progress" max="1" aria-label="Loading this job"></progress><p id="load-status" role="status">Preparing the scene…</p>`,
    button('level-select', 'Cancel', { id: 'cancel-load' })))
}

async function openJob(meta: ScenarioMeta): Promise<void> {
  const reason = lockReason(meta, familiesFor(meta.mode), save)
  if (reason) {
    renderGarage(reason, meta.id)
    return
  }
  exitGame()
  currentMeta = meta
  activeClass = meta.mode
  activeFamily = meta.family
  save.lastClass = meta.mode
  save.lastLevel = meta.id
  persist()
  const controller = new AbortController()
  loadAttempt = controller
  view = 'game'
  page.innerHTML = gameScreen(meta, save.settings)
  loadDialog(meta)
  try {
    const [{ GameSession: Session }, scenario] = await Promise.all([import('./game-session'), loadScenario(meta.id)])
    if (controller.signal.aborted) return
    const stage = page.querySelector<HTMLElement>('.game-screen')!
    stage.tabIndex = -1
    const candidate = new Session(scenario, stage, save.settings, audio, {
      change: () => {
        if (overlay === 'game' || !overlay) showGameDialog()
      },
      finish: recordCompletion,
    })
    game = candidate
    await candidate.load(controller.signal, fraction => {
      if (controller.signal.aborted) return
      const bar = dialog.querySelector('progress')
      if (bar && Number.isFinite(fraction)) bar.value = Math.max(0, Math.min(1, fraction))
      const status = dialog.querySelector('#load-status')
      if (status) status.textContent = fraction >= .8 ? 'Setting up the view…' : 'Loading this job’s models…'
    })
    if (controller.signal.aborted) return
    loadAttempt = undefined
    showGameDialog()
  } catch (error) {
    if (controller.signal.aborted) return
    console.error('Could not load job', error)
    game?.dispose()
    game = undefined
    loadAttempt = undefined
    const detail = error instanceof Error ? error.message : ''
    gameError = /webgl|graphics context/i.test(detail)
      ? 'Fender Bender needs a browser with WebGL 2 and hardware acceleration enabled.'
      : 'Check your connection or choose Retry to load this job again.'
    showGameDialog()
  }
}

function recordCompletion(session: GameSession): void {
  const { simulation, scenario } = session
  const candidate = { clean: simulation.clean, contacts: simulation.contactCount, hints: simulation.hintCount }
  const previous = save.done[scenario.id]
  if (!previous || Number(candidate.clean) > Number(previous.clean) || candidate.contacts < previous.contacts
    || (candidate.contacts === previous.contacts && candidate.hints < previous.hints)) {
    save.done[scenario.id] = candidate
  }
  persist()
}

function upcoming(meta: ScenarioMeta): { nextVariant?: ScenarioMeta; nextFamily?: ScenarioMeta } {
  const classFamilies = familiesFor(meta.mode)
  const familyIndex = classFamilies.findIndex(family => family.id === meta.family)
  const variants = classFamilies[familyIndex].variants
  const index = variants.findIndex(item => item.id === meta.id)
  return {
    nextVariant: variants[index + 1],
    nextFamily: index > 0 ? classFamilies[familyIndex + 1]?.variants[0] : undefined,
  }
}

function showGameDialog(): void {
  if (view !== 'game') return
  if (gameError) {
    dialogContent('game', panel('Job unavailable', 'Couldn’t open the scene', `<p>${safe(gameError)}</p>`,
      button('retry-load', 'Retry', { primary: true }) + button('options', 'Options') + button('level-select', 'Level select')))
    return
  }
  if (!game) {
    if (currentMeta) loadDialog(currentMeta)
    return
  }
  const sim = game.simulation
  const meta = game.scenario
  const tag = `${meta.id} · ${assistanceInfo[meta.assistance].title}`
  if (game.viewport && game.state !== 'results' && game.state !== 'restoring') {
    const portrait = game.viewport === 'portrait'
    const title = portrait ? 'Rotate to landscape' : 'Make more room'
    const detail = portrait ? 'Turn your device sideways to drive. Your attempt will stay here.' : 'Expand the window to fit the vehicle, the markers, and your controls.'
    const switchView = touch.matches && !document.fullscreenElement && document.fullscreenEnabled
      ? button('landscape', 'Try fullscreen', { primary: true }) : ''
    dialogContent('game', panel('Landscape play', title, `<p>${detail}</p>`, switchView + button('level-select', 'Level select')))
  } else if (game.state === 'driving') {
    closeDialog(false)
    game.host.focus({ preventScroll: true })
  } else if (game.state === 'brief') {
    const isTouch = touch.matches || navigator.maxTouchPoints > 0
    const keys = save.settings.keys
    const controls = isTouch ? 'Hold a steering arrow and D or R together. Stop brakes. Slow toggles precision speed.'
      : `${safe(displayKey(keys.left))} / ${safe(displayKey(keys.right))} steer. ${safe(displayKey(keys.forward))} / ${safe(displayKey(keys.reverse))} drive. ${safe(displayKey(keys.brake))} brakes. Hold ${safe(displayKey(keys.precision))} for precision speed.`
    const introduction = meta.assistance === 'guided' ? `<p>${controls}</p>` : ''
    dialogContent('game', panel(tag, meta.place, `<p>${safe(meta.objective)}</p>${introduction}`,
      button('start-drive', 'Start driving', { primary: true }) + button('level-select', 'Level select')))
  } else if (game.state === 'phase') {
    dialogContent('game', panel(tag, sim.phase.label, `<p>${safe(game.goalLabel)}</p>`,
      button('start-drive', 'Continue driving', { primary: true }) + button('level-select', 'Level select')))
  } else if (game.state === 'results') {
    const { nextVariant, nextFamily } = upcoming(meta)
    const next = nextVariant ? button('next-variant', `Next scenario · ${assistanceInfo[nextVariant.assistance].title}`, { primary: true }) : ''
    const family = nextFamily ? button('next-family', 'Next family', { primary: !nextVariant }) : ''
    const record = `<p>${safe(meta.place)}</p><dl class="result-stats"><div><dt>Contacts</dt><dd>${sim.contactCount}</dd></div><div><dt>Hints requested</dt><dd>${sim.hintCount}</dd></div></dl>`
    dialogContent('game', panel(tag, sim.clean ? 'Clean run' : 'Job complete', record,
      next + family + button('retry', 'Retry') + button('level-select', 'Level select')))
  } else if (game.state === 'restoring') {
    dialogContent('game', panel(tag, 'Graphics interrupted',
      '<p>The driving scene is paused. If the view stays unavailable, reload the job or return to the level list.</p>',
      button('retry-load', 'Reload job', { primary: true }) + button('level-select', 'Level select')))
  } else if (game.state === 'replay') {
    dialogContent('game', panel(tag, 'Contact replay',
      `<p>${sim.lastContact?.part === 'trailer' ? 'The trailer' : 'The vehicle'} made contact at the marked point.</p>`,
      button('close-replay', 'Close replay', { primary: true })),
    )
    dialog.classList.add('dialog--replay')
  } else {
    dialogContent('game', panel(tag, 'Paused', `<p>${safe(game.goalLabel)}</p>`,
      button('start-drive', 'Resume', { primary: true }) + button('restart', 'Restart')
      + (sim.phaseIndex > 0 ? button('checkpoint', 'Restart checkpoint') : '')
      + (game.canReplay ? button('replay', 'Replay contact') : '')
      + button('options', 'Options') + button('level-select', 'Level select')))
  }
}

async function fullscreen(landscape: boolean): Promise<void> {
  try {
    if (document.fullscreenElement && !landscape) await document.exitFullscreen()
    else if (!document.fullscreenElement) await document.documentElement.requestFullscreen()
    if (landscape) {
      const orientation = screen.orientation as ScreenOrientation & { lock?: (value: 'landscape') => Promise<void> }
      await orientation.lock?.('landscape')
    }
  } catch {
    // Keep the rotate prompt and options available when the browser refuses.
  }
  if (overlay === 'options') showOptions()
}

function closeCurrentOverlay(): void {
  dialog.classList.remove('dialog--replay')
  if (overlay === 'options') afterOptions()
  else if (overlay === 'bindings') showOptions()
  else if (overlay === 'confirm') {
    if (confirmation === 'reset') showOptions()
    else showGameDialog()
  } else if (overlay === 'credits') closeDialog()
  else if (overlay === 'game') {
    if (game?.state === 'replay') game.finishReplay()
    else if (game && !game.viewport && game.state === 'paused') game.start()
  }
}

function activate(action: string, key = ''): void {
  dialog.classList.remove('dialog--replay')
  switch (action) {
    case 'play':
      renderGarage('', activeFamily || undefined)
      break
    case 'home':
      renderHome(true)
      break
    case 'class':
      if (!Object.hasOwn(classInfo, key)) break
      activeClass = key as VehicleClass
      save.lastClass = activeClass
      persist()
      page.querySelector<HTMLElement>('.family-list')?.scrollTo(0, 0)
      renderGarage('', key)
      break
    case 'family':
      activeFamily = key
      renderGarage('', key)
      break
    case 'scenario': {
      const scenario = findScenarioMeta(key)
      if (scenario) void openJob(scenario)
      break
    }
    case 'options': showOptions(); break
    case 'credits': showCredits(); break
    case 'close': closeCurrentOverlay(); break
    case 'bindings': dialogContent('bindings', bindings(save.settings)); break
    case 'rebind':
      waitingForKey = key as Action
      dialogContent('bindings', bindings(save.settings, waitingForKey), `[data-key="${key}"]`)
      break
    case 'reset-bindings':
      waitingForKey = undefined
      save.settings = { ...save.settings, keys: { ...defaultKeys } }
      persist()
      applySettings()
      dialogContent('bindings', bindings(save.settings, undefined, 'Default bindings restored.'))
      break
    case 'fullscreen': void fullscreen(false); break
    case 'landscape': void fullscreen(true); break
    case 'clear-progress': showConfirm('reset'); break
    case 'cancel-confirm': closeCurrentOverlay(); break
    case 'confirm': {
      if (confirmation === 'leave') renderGarage()
      else if (confirmation === 'restart') {
        game?.restart()
        showGameDialog()
      }
      else if (confirmation === 'checkpoint') {
        game?.restart(true)
        showGameDialog()
      }
      else if (confirmation === 'reset') {
        save.done = {}
        save.lastLevel = undefined
        persist()
        if (view === 'garage') renderGarage()
        else if (view === 'home') renderHome()
        showOptions()
      }
      confirmation = undefined
      break
    }
    case 'level-select':
      if (game?.touched && (game.state === 'paused' || game.state === 'phase' || !!game.viewport)) showConfirm('leave')
      else renderGarage()
      break
    case 'retry-load':
      if (currentMeta) void openJob(currentMeta)
      break
    case 'start-drive': game?.start(); break
    case 'pause': game?.pause(); break
    case 'restart':
      if (game?.touched) showConfirm('restart')
      else game?.restart()
      break
    case 'checkpoint': showConfirm('checkpoint'); break
    case 'retry': game?.restart(); break
    case 'hint': game?.hintAction(); break
    case 'coach': game?.openCoach(); break
    case 'dismiss-guide': game?.dismissGuide(); break
    case 'overview': game?.toggleOverview(); break
    case 'precision': game?.togglePrecision(); break
    case 'replay': game?.playReplay(); break
    case 'close-replay': game?.finishReplay(); break
    case 'next-variant':
    case 'next-family': {
      if (!currentMeta) break
      const next = upcoming(currentMeta)
      const scenario = action === 'next-variant' ? next.nextVariant : next.nextFamily
      if (scenario) void openJob(scenario)
      break
    }
  }
}

app.addEventListener('click', event => {
  const node = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!node) return
  audio.unlock()
  audio.play('click')
  activate(node.dataset.action!, node.dataset.key)
})

function updateSetting(event: Event): void {
  const node = event.target
  if (!(node instanceof HTMLInputElement || node instanceof HTMLSelectElement)) return
  const name = node.dataset.setting as keyof Settings | undefined
  if (!name) return
  let patch: Partial<Settings> = {}
  if (name === 'graphics') patch = { graphics: node.value as Graphics }
  else if (node instanceof HTMLInputElement && node.type === 'checkbox') patch = { [name]: node.checked }
  else if (node instanceof HTMLInputElement && node.type === 'range') {
    patch = { [name]: node.valueAsNumber / 100 }
    const output = node.nextElementSibling
    if (output) output.textContent = `${node.value}%`
  }
  save.settings = { ...save.settings, ...patch }
  persist()
  applySettings()
}

dialog.addEventListener('input', event => {
  if (event.target instanceof HTMLInputElement && event.target.type === 'range') updateSetting(event)
})
dialog.addEventListener('change', updateSetting)
dialog.addEventListener('cancel', event => {
  event.preventDefault()
  closeCurrentOverlay()
})
touch.addEventListener('change', applySettings)
reducedMotion.addEventListener('change', applySettings)

window.addEventListener('keydown', event => {
  if (!waitingForKey || overlay !== 'bindings' || event.repeat) return
  const action = waitingForKey
  event.preventDefault()
  event.stopImmediatePropagation()
  if (event.code === 'Escape') {
    waitingForKey = undefined
    dialogContent('bindings', bindings(save.settings, undefined, 'Binding unchanged.'), `[data-key="${action}"]`)
    return
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.code === 'Tab' || /^(Alt|Meta|Control|CapsLock)/.test(event.code)) {
    dialogContent('bindings', bindings(save.settings, action, 'Choose a movement key or another single key.'), `[data-key="${action}"]`)
    return
  }
  const conflict = (Object.keys(actionLabels) as Action[]).find(other => other !== action && save.settings.keys[other] === event.code)
  if (conflict) {
    dialogContent('bindings', bindings(save.settings, action, `${actionLabels[conflict]} already uses that key.`), `[data-key="${action}"]`)
    return
  }
  save.settings = { ...save.settings, keys: { ...save.settings.keys, [action]: event.code } }
  persist()
  applySettings()
  waitingForKey = undefined
  dialogContent('bindings', bindings(save.settings, undefined, 'Binding saved.'), `[data-key="${action}"]`)
}, { capture: true })

applySettings()
renderHome()
