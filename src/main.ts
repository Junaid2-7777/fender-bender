import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource-variable/dm-sans'
import './styles.css'
import { campaignFamilies, findScenarioMeta, loadScenario } from './campaign'
import { GameAudio } from './audio'
import { focusByArrow, isArrowKey } from './keyboard-navigation'
import { actionLabels, canStoreSave, defaultKeys, isSaveStorageKey, readSave, recordCompletion, refreshSave, resetProgress, saveSelection, saveSettings } from './settings'
import type { Action, Settings, SettingsPatch } from './settings'
import type { GameSession, ReplayPlayback } from './game-session'
import type { Graphics, ScenarioMeta, VehicleClass } from './scenario-types'
import { assistanceInfo, bindings, button, classInfo, drivingControls, gameScreen, garage, home, options, safe } from './screens'
import { lockReason, rememberedFamily } from './progress'
import { viewportIssue, type ViewportIssue } from './viewport'

type Overlay = 'options' | 'bindings' | 'credits' | 'controls' | 'confirm' | 'viewport' | 'game' | ''
type Confirmation = 'restart' | 'leave' | 'reset' | 'checkpoint'
type BlockedViewport = Exclude<ViewportIssue, ''>
type DialogStyle = 'brief' | 'checkpoint' | 'result' | 'failed' | 'replay'

const app = document.querySelector<HTMLElement>('#app')!
const page = document.createElement('div')
const dialog = document.createElement('dialog')
dialog.className = 'dialog'
dialog.setAttribute('aria-labelledby', 'dialog-title')
app.append(page, dialog)

const save = readSave()
const audio = new GameAudio(save.settings)
let storageAvailable = canStoreSave()
let view: 'home' | 'garage' | 'game' = 'home'
let overlay: Overlay = ''
let confirmation: Confirmation | undefined
let waitingForKey: Action | undefined
let activeClass = save.lastClass || 'car'
let activeFamily = rememberedFamily(familiesFor(activeClass), activeClass, save)
const familyScroll: Partial<Record<VehicleClass, number>> = {}
let game: GameSession | undefined
let pendingJob: { meta: ScenarioMeta; issue: BlockedViewport } | undefined
let loadAttempt: AbortController | undefined
let gameError = ''
let currentMeta: ScenarioMeta | undefined
let runAfterReset = false
let resultMilestone = ''
let runGeneration: string | undefined
let focusBeforeDialog: HTMLElement | null = null
let pressedDialogButton: HTMLButtonElement | null = null

const touch = matchMedia('(any-pointer: coarse)')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
new ResizeObserver(() => game?.refreshDock()).observe(dialog, { box: 'border-box' })

function sessionSettings(): Settings {
  return { ...save.settings, reducedMotion: save.settings.reducedMotion || reducedMotion.matches }
}

function applySettings(): void {
  const root = document.documentElement
  const values = sessionSettings()
  root.classList.toggle('touch-input', touch.matches || navigator.maxTouchPoints > 0)
  root.classList.toggle('swap-thumbs', values.swapThumbs)
  root.classList.toggle('large-text', values.largeText)
  root.classList.toggle('high-contrast', values.highContrast)
  root.classList.toggle('reduced-motion', values.reducedMotion)
  audio.update(values)
  game?.refreshSettings(values)
}

function familiesFor(mode: VehicleClass) {
  return campaignFamilies.filter(family => family.mode === mode)
}

function exitGame(): void {
  pendingJob = undefined
  loadAttempt?.abort()
  loadAttempt = undefined
  game?.dispose()
  game = undefined
  currentMeta = undefined
  gameError = ''
  runAfterReset = false
  resultMilestone = ''
  runGeneration = undefined
}

function renderHome(focus: 'play' | 'options' | null = 'play'): void {
  exitGame()
  closeDialog(false)
  view = 'home'
  page.innerHTML = home()
  window.scrollTo(0, 0)
  if (focus) page.querySelector<HTMLElement>(`[data-action="${focus}"]`)?.focus({ preventScroll: true })
}

function renderGarage(note = '', focus?: string): void {
  const wasGame = view === 'game'
  const focusKey = focus ?? (wasGame ? currentMeta?.id : undefined)
  const currentList = page.querySelector<HTMLElement>('.family-list')
  const outgoingClass = currentList?.dataset.mode as VehicleClass | undefined
  if (currentList && outgoingClass) familyScroll[outgoingClass] = currentList.scrollTop
  const validFamilies = familiesFor(activeClass)
  if (!validFamilies.some(item => item.id === activeFamily)) {
    activeFamily = rememberedFamily(validFamilies, activeClass, save)
  }
  if (wasGame) exitGame()
  closeDialog(false)
  view = 'garage'
  page.innerHTML = garage(activeClass, activeFamily, campaignFamilies, save, note)
  const list = page.querySelector<HTMLElement>('.family-list')!
  list.scrollTop = familyScroll[activeClass] ?? 0
  const selected = list.querySelector<HTMLElement>('[aria-selected="true"]')
  if (selected) {
    const top = selected.offsetTop
    const bottom = top + selected.offsetHeight
    if (top < list.scrollTop || selected.offsetHeight > list.clientHeight) list.scrollTop = top
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
  }
  const key = focusKey && CSS.escape(focusKey)
  const target = key ? page.querySelector<HTMLElement>(`[data-action="scenario"][data-key="${key}"]`)
    ?? page.querySelector<HTMLElement>(`[data-key="${key}"], [data-action="${key}"]`) : null
  const nextFocus = target ?? (wasGame ? selected : null) ?? document.getElementById('garage-back')
  nextFocus?.focus({ preventScroll: true })
  if (nextFocus?.matches('[data-action="scenario"]')) nextFocus.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function dialogContent(kind: Overlay, content: string, focusSelector = 'button', style?: DialogStyle): void {
  if (!dialog.open) focusBeforeDialog = document.activeElement as HTMLElement | null
  if (kind !== 'bindings') waitingForKey = undefined
  dialog.className = style ? `dialog dialog--${style}${style === 'failed' ? ' dialog--result' : ''}` : 'dialog'
  overlay = kind
  dialog.innerHTML = content
  if (!dialog.open) dialog.showModal()
  dialog.querySelector<HTMLElement>(focusSelector)?.focus()
}

function closeDialog(restoreFocus = true): void {
  if (overlay === 'viewport') pendingJob = undefined
  overlay = ''
  waitingForKey = undefined
  if (dialog.open) dialog.close()
  if (restoreFocus && focusBeforeDialog?.isConnected) focusBeforeDialog.focus()
  focusBeforeDialog = null
}

function cancelBindingCapture(): void {
  const action = waitingForKey
  if (!action) return
  waitingForKey = undefined
  if (overlay === 'bindings') {
    dialogContent('bindings', bindings(save.settings, undefined, 'Binding unchanged.'), `[data-key="${action}"]`)
  }
}

function panel(label: string, title: string, content: string, actions: string): string {
  return `<div class="panel-title"><h2 id="dialog-title" tabindex="-1">${safe(title)}</h2>${label ? `<p class="modal-tag">${safe(label)}</p>` : ''}</div>${content}<div class="dialog-actions">${actions}</div>`
}

function showOptions(focusSelector = 'button'): void {
  if (game?.state === 'driving') game.pause()
  dialogContent('options', options(save.settings, storageAvailable), focusSelector)
}

function afterOptions(): void {
  if (view === 'game') showGameDialog('[data-action="options"]')
  else closeDialog()
}

function showControls(): void {
  const isTouch = touch.matches || navigator.maxTouchPoints > 0
  const instructions = isTouch
    ? 'Hold a steering arrow and a pedal together to turn. Lift off to slow down, or hold the brake to stop.'
    : 'Steer while moving forward or back. Release the movement control to slow down.'
  dialogContent('controls', panel('', 'Driving controls',
    `<p>${instructions}</p>` + drivingControls(save.settings, isTouch),
    button('close', 'Back to pause', { primary: true })))
}

function showCredits(): void {
  dialogContent('credits', panel('', 'Credits',
    `<p>Built by Junaid. The title diorama and courses share original Blender models.</p><p>Made with Three.js and Vite. Typeset in Barlow Condensed and DM Sans.</p><p><a href="${import.meta.env.BASE_URL}licenses/audio.txt" target="_blank" rel="noopener">Audio credits ↗</a> · <a href="https://github.com/Junaid2-7777/fender-bender" target="_blank" rel="noopener">Source on GitHub ↗</a></p>`,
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
  dialogContent('confirm', panel('', name, `<p>${detail}</p>`,
    button('cancel-confirm', 'Cancel') + button('confirm', reset ? 'Reset progress' : action === 'leave' ? 'Leave job' : 'Restart', { primary: true })))
}

function loadDialog(meta: ScenarioMeta): void {
  dialogContent('game', panel(assistanceInfo[meta.assistance].title, meta.place,
    `<p>${safe(meta.objective)}</p><progress class="loading-progress" max="1" aria-label="Loading this job"></progress><p id="load-status" role="status">Preparing the scene…</p>`,
    button('level-select', 'Cancel', { id: 'cancel-load' })))
}

function currentViewportIssue(): ViewportIssue {
  return viewportIssue(window.visualViewport?.width ?? innerWidth, window.visualViewport?.height ?? innerHeight)
}

function showViewportDialog(issue: BlockedViewport, meta?: ScenarioMeta, focusSelector?: string): void {
  const portrait = issue === 'portrait'
  const title = portrait ? 'Rotate to landscape' : 'Make more room'
  const detail = portrait
    ? meta ? 'Turn your device sideways to load this job.' : 'Turn your device sideways to drive. Your attempt will stay here.'
    : 'Expand the window to fit the vehicle, the markers, and your controls.'
  const fullscreen = (touch.matches || navigator.maxTouchPoints > 0) && !document.fullscreenElement && document.fullscreenEnabled
    ? button('landscape', 'Try fullscreen', { primary: true }) : ''
  const leave = meta ? button('cancel-viewport', 'Cancel') : button('level-select', 'Level select')
  dialogContent(meta ? 'viewport' : 'game', panel(meta ? `${meta.id} · ${meta.place}` : 'Landscape play', title, `<p>${detail}</p>`, fullscreen + leave), focusSelector)
}

function waitForViewport(meta: ScenarioMeta, issue: BlockedViewport): void {
  if (view !== 'garage') {
    activeClass = meta.mode
    activeFamily = meta.family
    renderGarage('', meta.id)
  }
  pendingJob = { meta, issue }
  showViewportDialog(issue, meta)
}

function checkPendingViewport(redraw = false): void {
  const pending = pendingJob
  if (!pending || view !== 'garage' || overlay !== 'viewport') return
  const issue = currentViewportIssue()
  if (issue) {
    if (redraw || issue !== pending.issue) {
      pending.issue = issue
      showViewportDialog(issue, pending.meta)
    }
    return
  }
  pendingJob = undefined
  void openJob(pending.meta)
}

async function openJob(meta: ScenarioMeta): Promise<void> {
  refreshSave(save)
  const reason = lockReason(meta, familiesFor(meta.mode), save)
  if (reason) {
    renderGarage(reason, meta.id)
    page.querySelector<HTMLElement>(`[data-action="scenario"][data-key="${CSS.escape(meta.id)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    return
  }
  const issue = currentViewportIssue()
  if (issue) {
    waitForViewport(meta, issue)
    return
  }
  exitGame()
  currentMeta = meta
  activeClass = meta.mode
  activeFamily = meta.family
  storageAvailable = saveSelection(save, { lastClass: meta.mode, lastLevel: meta.id, lastFamily: { [meta.mode]: meta.family } })
  runGeneration = save.progressGeneration
  const controller = new AbortController()
  loadAttempt = controller
  view = 'game'
  page.innerHTML = gameScreen(meta, save.settings)
  loadDialog(meta)
  try {
    const [{ GameSession: Session }, scenario] = await Promise.all([import('./game-session'), loadScenario(meta.id)])
    if (controller.signal.aborted) return
    const issue = currentViewportIssue()
    if (issue) {
      waitForViewport(meta, issue)
      return
    }
    const stage = page.querySelector<HTMLElement>('.game-screen')!
    stage.tabIndex = -1
    const candidate = new Session(scenario, stage, sessionSettings(), audio, {
      change: () => {
        if (overlay === 'game' || !overlay) {
          if (candidate.state === 'paused') applySettings()
          showGameDialog()
        }
      },
      finish: session => storeCompletion(session, runGeneration),
      playback: updateReplay,
      dockInset: () => Math.max(0, stage.clientHeight - dialog.getBoundingClientRect().top),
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

function storeCompletion(session: GameSession, attemptGeneration?: string): void {
  const sim = session.simulation
  const { id, mode } = session.scenario
  refreshSave(save)
  const firstFinish = !save.done[id]
  storageAvailable = recordCompletion(save, id, {
    clean: sim.clean, contacts: sim.contactCount, hints: sim.hintCount,
  }, attemptGeneration)
  runAfterReset = !!attemptGeneration && attemptGeneration !== save.progressGeneration
  resultMilestone = ''
  if (firstFinish && !runAfterReset && save.done[id]) {
    const allJobs = campaignFamilies.flatMap(family => family.variants)
    if (allJobs.every(job => save.done[job.id])) resultMilestone = 'Campaign complete'
    else if (allJobs.filter(job => job.mode === mode).every(job => save.done[job.id])) {
      resultMilestone = `All ${classInfo[mode].name} jobs complete`
    }
  }
}

function restartJob(fromCheckpoint = false): void {
  if (!game) return
  if (!fromCheckpoint) {
    refreshSave(save)
    const reason = lockReason(game.scenario, familiesFor(game.scenario.mode), save)
    if (reason) {
      renderGarage(reason)
      return
    }
    runGeneration = save.progressGeneration
    runAfterReset = false
  }
  resultMilestone = ''
  game.restart(fromCheckpoint)
}

function upcoming(meta: ScenarioMeta): { nextVariant?: ScenarioMeta; nextFamily?: ScenarioMeta } {
  const classFamilies = familiesFor(meta.mode)
  const familyIndex = classFamilies.findIndex(family => family.id === meta.family)
  const variants = classFamilies[familyIndex].variants
  const index = variants.findIndex(item => item.id === meta.id)
  const unlocked = (item?: ScenarioMeta) => item && !lockReason(item, classFamilies, save) ? item : undefined
  return {
    nextVariant: unlocked(variants[index + 1]),
    nextFamily: index > 0 ? unlocked(classFamilies[familyIndex + 1]?.variants[0]) : undefined,
  }
}

function showGameDialog(focusSelector?: string): void {
  if (view !== 'game') return
  if (gameError) {
    dialogContent('game', panel('Job unavailable', 'Couldn’t open the scene', `<p>${safe(gameError)}</p>`,
      button('retry-load', 'Retry', { primary: true }) + button('options', 'Options') + button('level-select', 'Level select')), focusSelector)
    return
  }
  if (!game) {
    if (currentMeta) loadDialog(currentMeta)
    return
  }
  const sim = game.simulation
  const meta = game.scenario
  const tag = `${meta.id} · ${assistanceInfo[meta.assistance].title}`
  if (game.viewport && game.state !== 'results' && game.state !== 'failed' && game.state !== 'restoring') {
    showViewportDialog(game.viewport, undefined, focusSelector)
  } else if (game.state === 'driving') {
    closeDialog(false)
    game.host.focus({ preventScroll: true })
  } else if (game.state === 'brief') {
    const isTouch = touch.matches || navigator.maxTouchPoints > 0
    const firstRun = meta.assistance === 'guided'
      && !familiesFor(meta.mode).some(family => family.variants.some(variant => save.done[variant.id]))
    const introduction = firstRun ? drivingControls(save.settings, isTouch) : ''
    const rule = meta.guidedRoute ? '<span class="brief-rule brief-rule--guided">Follow steering signs. Stop at crossbars.</span>'
      : meta.assistance === 'guided' ? '' : '<span class="brief-rule">Contact ends this run.</span>'
    dialogContent('game', panel(tag, meta.place, `<p>${safe(meta.objective)}${rule}</p>${introduction}`,
      button('start-drive', 'Start driving', { primary: true }) + button('level-select', 'Level select')),
    'button', 'brief')
  } else if (game.state === 'phase') {
    const part = `${meta.id} · Part ${sim.phaseIndex + 1} of ${meta.phases.length}`
    dialogContent('game', panel(part, sim.phase.label, `<p>${safe(game.goalLabel)}</p>`,
      button('start-drive', 'Continue driving', { primary: true }) + button('level-select', 'Level select')),
    focusSelector ?? '#dialog-title', 'checkpoint')
  } else if (game.state === 'failed') {
    const replay = game.canReplay ? button('replay', 'Replay contact') : ''
    const focus = replay && dialog.classList.contains('dialog--replay') ? '[data-action="replay"]' : '#dialog-title'
    dialogContent('game', panel(`${meta.id} · ${meta.place}`, 'Fender bent',
      `<p class="result-contact">${safe(sim.lastContact?.message ?? 'The vehicle made contact')}.</p>`,
      button('retry', 'Retry job', { primary: true }) + replay + button('level-select', 'Level select')), focus, 'failed')
  } else if (game.state === 'results') {
    const { nextVariant, nextFamily } = upcoming(meta)
    const next = !resultMilestone && nextVariant ? button('next-variant', `Next job · ${assistanceInfo[nextVariant.assistance].title}`, { primary: true }) : ''
    const family = !resultMilestone && !nextVariant && nextFamily ? button('next-family', 'Next maneuver', { primary: true }) : ''
    const record = `<dl class="result-stats${sim.clean ? ' result-stats--clean' : ''}"><div><dt>Contacts</dt><dd>${sim.contactCount}</dd></div>${meta.assistance === 'hint' ? `<div><dt>Hints requested</dt><dd>${sim.hintCount}</dd></div>` : ''}</dl>`
    const retry = lockReason(meta, familiesFor(meta.mode), save) ? '' : button('retry', 'Retry')
    const replay = game.canReplay ? button('replay', 'Replay contact') : ''
    const focus = replay && dialog.classList.contains('dialog--replay') ? '[data-action="replay"]' : '#dialog-title'
    const milestone = resultMilestone ? `<p class="result-milestone">${safe(resultMilestone)}</p>` : ''
    const resetNote = runAfterReset ? '<p>Progress was reset while this job was open. Start a fresh attempt to save a new result.</p>' : ''
    const browse = button('level-select', 'Level select', { primary: !!resultMilestone })
    const actions = resultMilestone ? browse + replay + retry : next + family + replay + retry + browse
    dialogContent('game', panel(`${meta.id} · ${meta.place}`, sim.clean ? 'Clean run' : 'Job complete', record + milestone + resetNote,
      actions), focus, 'result')
  } else if (game.state === 'restoring') {
    dialogContent('game', panel(tag, 'Graphics interrupted',
      '<p>The driving scene is paused. If the view stays unavailable, reload the job or return to the level list.</p>',
      button('retry-load', 'Reload job', { primary: true }) + button('level-select', 'Level select')))
  } else if (game.state === 'replay') {
    const playback = game.replayPlayback
    const hasTimeline = playback && playback.duration > 0
    const timeline = hasTimeline ? `<label class="replay-timeline">
      <span>Time before contact</span>
      <input id="replay-position" type="range" min="0" max="100" value="0" step="1">
      <span id="replay-time" aria-hidden="true"></span>
    </label>` : ''
    const transport = hasTimeline ? button('toggle-replay', playback.playing ? 'Pause replay' : 'Play replay', { id: 'transport-replay' }) : ''
    const contact = sim.lastContact
    const part = contact && meta.phases.length > 1 ? `Part ${contact.phase + 1} · ` : ''
    dialogContent('game', panel(tag, 'Contact replay',
      `<p>${part}${safe(contact?.message ?? 'Vehicle made contact')}.</p>${timeline}`,
      transport + button('close-replay', 'Close replay', { primary: true })),
      '[data-action="close-replay"]', 'replay',
    )
    if (playback) updateReplay(playback)
  } else {
    const focus = game.canReplay && dialog.classList.contains('dialog--replay') ? '[data-action="replay"]' : focusSelector
    dialogContent('game', panel(tag, 'Paused', `<p>${safe(game.goalLabel)}</p>`,
      button('start-drive', 'Resume', { primary: true }) + button('restart', 'Restart')
      + (sim.phaseIndex > 0 ? button('checkpoint', 'Restart checkpoint') : '')
      + (game.canReplay ? button('replay', 'Replay contact') : '')
      + button('controls', 'Controls') + button('options', 'Options') + button('level-select', 'Level select')), focus)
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
  if (overlay === 'viewport') checkPendingViewport(true)
}

function updateReplay(playback: ReplayPlayback): void {
  const input = dialog.querySelector<HTMLInputElement>('#replay-position')
  if (!input) return
  input.value = String(Math.round(100 * playback.elapsed / playback.duration))
  const seconds = playback.duration - playback.elapsed
  input.setAttribute('aria-valuetext', seconds > 0 ? seconds.toFixed(2) + ' seconds before contact' : 'At contact')
  const output = dialog.querySelector('#replay-time')
  if (output) output.textContent = seconds.toFixed(2) + ' s'
  const button = dialog.querySelector('#transport-replay')
  const action = playback.playing ? 'Pause replay' : playback.elapsed >= playback.duration ? 'Replay again' : 'Play replay'
  if (button && button.textContent !== action) button.textContent = action
}

function closeCurrentOverlay(): void {
  if (overlay === 'options') afterOptions()
  else if (overlay === 'bindings') showOptions('[data-action="bindings"]')
  else if (overlay === 'controls') showGameDialog('[data-action="controls"]')
  else if (overlay === 'confirm') {
    const back = confirmation === 'reset' ? 'clear-progress' : confirmation === 'leave' ? 'level-select' : confirmation
    const focus = back ? `[data-action="${back}"]` : 'button'
    if (confirmation === 'reset') showOptions(focus)
    else showGameDialog(focus)
  } else if (overlay === 'credits') closeDialog()
  else if (overlay === 'viewport') closeDialog()
  else if (overlay === 'game') {
    if (loadAttempt && currentMeta && dialog.querySelector('#cancel-load')) renderGarage('', currentMeta.id)
    else if (game?.state === 'replay') game.finishReplay()
    else if (game && !game.viewport && game.state === 'paused') game.start()
    else activate('level-select')
  }
}

function activate(action: string, key = ''): void {
  switch (action) {
    case 'play':
      renderGarage('', activeClass)
      break
    case 'home':
      renderHome()
      break
    case 'class':
      if (!Object.hasOwn(classInfo, key)) break
      activeClass = key as VehicleClass
      activeFamily = rememberedFamily(familiesFor(activeClass), activeClass, save)
      storageAvailable = saveSelection(save, { lastClass: activeClass })
      renderGarage('', key)
      break
    case 'family':
      if (!familiesFor(activeClass).some(family => family.id === key)) break
      activeFamily = key
      storageAvailable = saveSelection(save, { lastFamily: { [activeClass]: key } })
      renderGarage('', key)
      break
    case 'continue':
    case 'scenario': {
      const scenario = findScenarioMeta(key)
      if (scenario) void openJob(scenario)
      break
    }
    case 'options': showOptions(overlay === 'bindings' ? '[data-action="bindings"]' : undefined); break
    case 'credits': showCredits(); break
    case 'controls': showControls(); break
    case 'close': closeCurrentOverlay(); break
    case 'bindings': dialogContent('bindings', bindings(save.settings)); break
    case 'rebind':
      waitingForKey = key as Action
      dialogContent('bindings', bindings(save.settings, waitingForKey), `[data-key="${key}"]`)
      break
    case 'reset-bindings':
      waitingForKey = undefined
      storageAvailable = saveSettings(save, { keys: defaultKeys })
      applySettings()
      dialogContent('bindings', bindings(save.settings, undefined, 'Default bindings restored.'))
      break
    case 'fullscreen': void fullscreen(false); break
    case 'landscape': void fullscreen(true); break
    case 'cancel-viewport': closeDialog(); break
    case 'clear-progress': showConfirm('reset'); break
    case 'cancel-confirm': closeCurrentOverlay(); break
    case 'confirm': {
      if (confirmation === 'leave') renderGarage()
      else if (confirmation === 'restart') {
        restartJob()
        showGameDialog()
      }
      else if (confirmation === 'checkpoint') {
        restartJob(true)
        showGameDialog()
      }
      else if (confirmation === 'reset') {
        storageAvailable = resetProgress(save)
        activeFamily = familiesFor(activeClass)[0]?.id ?? ''
        if (view === 'garage') renderGarage('', 'options')
        else if (view === 'home') renderHome('options')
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
      else restartJob()
      break
    case 'checkpoint': showConfirm('checkpoint'); break
    case 'retry': restartJob(); break
    case 'hint': game?.hintAction(); break
    case 'coach': game?.openCoach(); break
    case 'dismiss-guide': game?.dismissGuide(); break
    case 'overview': game?.toggleOverview(); break
    case 'precision': game?.togglePrecision(); break
    case 'replay': game?.playReplay(); break
    case 'toggle-replay': game?.toggleReplay(); break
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

app.addEventListener('pointerdown', event => {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  pressedDialogButton = button && dialog.contains(button) ? button : null
}, { capture: true })

app.addEventListener('click', event => {
  const node = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]')
  if (!node) return
  // A release from a driving control can land on a dialog that opened during the hold.
  const startedHere = node === pressedDialogButton
  pressedDialogButton = null
  if (dialog.contains(node) && event.isTrusted && event.detail > 0 && !startedHere) {
    event.preventDefault()
    return
  }
  if (event.isTrusted) audio.unlock()
  audio.play('click')
  activate(node.dataset.action!, node.dataset.key)
})

function navigateGarage(key: string, target: HTMLElement | null): boolean {
  const action = target?.dataset.action
  const selectClass = () => page.querySelector<HTMLElement>('[data-action="class"][aria-selected="true"]')?.focus()
  const selectManeuver = () => page.querySelector<HTMLElement>('[data-action="family"][aria-selected="true"]')?.focus()
  const selectJob = () => page.querySelector<HTMLElement>('[data-action="scenario"]:not([aria-disabled="true"])')?.focus()

  if (action === 'class' && (key === 'Enter' || key === 'ArrowDown')) selectManeuver()
  else if (action === 'class' && key === 'ArrowUp') document.getElementById('garage-back')?.focus()
  else if (action === 'family' && (key === 'Enter' || key === 'ArrowRight')) selectJob()
  else if (action === 'family' && key === 'ArrowLeft') selectClass()
  else if (target?.closest('#family-detail') && key === 'ArrowLeft') selectManeuver()
  else if (target?.matches('#family-detail') && (key === 'Enter' || key === 'ArrowRight')) selectJob()
  else if (target?.closest('.garage-head') && key === 'ArrowDown') selectClass()
  else if (target?.getAttribute('role') === 'tab') {
    const list = target.parentElement!
    const vertical = list.getAttribute('aria-orientation') === 'vertical'
    const previous = vertical ? 'ArrowUp' : 'ArrowLeft'
    const next = vertical ? 'ArrowDown' : 'ArrowRight'
    if (![previous, next, 'Home', 'End'].includes(key)) return false
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'))
    const current = tabs.indexOf(target)
    const index = key === 'Home' ? 0 : key === 'End' ? tabs.length - 1
      : (current + (key === previous ? -1 : 1) + tabs.length) % tabs.length
    const tab = tabs[index]
    if (tab !== target) activate(tab.dataset.action!, tab.dataset.key)
  } else if (isArrowKey(key)) {
    const group = target?.closest<HTMLElement>('#family-detail, .garage-head')
    if (group) focusByArrow(group, target, key)
    else selectClass()
  } else return false
  return true
}

function updateSetting(event: Event): void {
  const node = event.target
  if (!(node instanceof HTMLInputElement || node instanceof HTMLSelectElement)) return
  const name = node.dataset.setting as keyof Settings | undefined
  if (!name) return
  let patch: SettingsPatch = {}
  if (name === 'graphics') patch = { graphics: node.value as Graphics }
  else if (node instanceof HTMLInputElement && node.type === 'checkbox') patch = { [name]: node.checked }
  else if (node instanceof HTMLInputElement && node.type === 'range') {
    patch = { [name]: node.valueAsNumber / 100 }
    const output = node.nextElementSibling
    const percent = `${node.value}%`
    node.setAttribute('aria-valuetext', percent)
    if (output) output.textContent = percent
  }
  storageAvailable = saveSettings(save, patch)
  applySettings()
  if (event.isTrusted && (name === 'mute' || (node instanceof HTMLInputElement && node.type === 'range'))) audio.unlock()
}

dialog.addEventListener('input', event => {
  if (!(event.target instanceof HTMLInputElement) || event.target.type !== 'range') return
  if (event.target.id === 'replay-position') game?.scrubReplay(event.target.valueAsNumber / 100)
  else updateSetting(event)
})
dialog.addEventListener('change', updateSetting)
dialog.addEventListener('cancel', event => {
  event.preventDefault()
  closeCurrentOverlay()
})
let refreshingSave = false
window.addEventListener('storage', event => {
  if (!isSaveStorageKey(event.key) || refreshingSave) return
  refreshingSave = true
  requestAnimationFrame(() => {
    refreshingSave = false
    storageAvailable = refreshSave(save)
    if (view === 'game') {
      if (game?.state === 'driving' || game?.state === 'replay') return
      applySettings()
      if (overlay === 'game' && game?.state === 'results') showGameDialog()
    } else {
      applySettings()
      if (view === 'garage' && !dialog.open) {
        const focus = (document.activeElement as HTMLElement | null)?.dataset
        renderGarage('', focus?.key ?? focus?.action)
      }
    }
  })
})
touch.addEventListener('change', applySettings)
reducedMotion.addEventListener('change', applySettings)
window.addEventListener('resize', () => checkPendingViewport())
window.visualViewport?.addEventListener('resize', () => checkPendingViewport())
document.addEventListener('fullscreenchange', () => {
  checkPendingViewport(true)
  const toggle = overlay === 'options' ? dialog.querySelector<HTMLButtonElement>('[data-action="fullscreen"]') : null
  if (toggle) toggle.textContent = document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen'
})
window.addEventListener('pagehide', () => {
  if (loadAttempt && currentMeta) renderGarage('', currentMeta.id)
  else if (pendingJob) closeDialog(false)
})
window.addEventListener('blur', cancelBindingCapture)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) cancelBindingCapture()
})

window.addEventListener('keydown', event => {
  if (!waitingForKey || overlay !== 'bindings' || event.repeat) return
  if (event.code === 'Tab') {
    cancelBindingCapture()
    return
  }
  const action = waitingForKey
  event.preventDefault()
  event.stopImmediatePropagation()
  if (event.code === 'Escape') {
    cancelBindingCapture()
    return
  }
  if (event.altKey || event.ctrlKey || event.metaKey || /^(Alt|Meta|Control|CapsLock|F\d+$|Unidentified)/.test(event.code)) {
    dialogContent('bindings', bindings(save.settings, action, 'Choose a movement key or another single key.'), `[data-key="${action}"]`)
    return
  }
  const conflict = (Object.keys(actionLabels) as Action[]).find(other => other !== action && save.settings.keys[other] === event.code)
  if (conflict) {
    dialogContent('bindings', bindings(save.settings, action, `${actionLabels[conflict]} already uses that key.`), `[data-key="${action}"]`)
    return
  }
  storageAvailable = saveSettings(save, { keys: { [action]: event.code } })
  applySettings()
  waitingForKey = undefined
  dialogContent('bindings', bindings(save.settings, undefined, 'Binding saved.'), `[data-key="${action}"]`)
}, { capture: true })

window.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const { key } = event
  const target = event.target instanceof HTMLElement ? event.target : null
  const inMenu = dialog.open || view !== 'game'

  if (inMenu && event.repeat && (key === 'Enter' || key === 'Escape' || key === ' ')) {
    event.preventDefault()
    return
  }

  if (dialog.open) {
    // Selects and sliders own their arrow keys. Escape uses the dialog's cancel event.
    if (target?.matches('input:not([type="checkbox"]), select, textarea')) return
    if (isArrowKey(key)) focusByArrow(dialog, target, key)
    else if (key === 'Enter' && target instanceof HTMLInputElement && target.type === 'checkbox') target.click()
    else if (key === 'Enter' && target?.id === 'dialog-title') {
      const primary = dialog.querySelector<HTMLButtonElement>('.button--primary, button[data-action="level-select"]')
      primary?.click()
    } else return
  } else if (key === 'Escape' && view === 'garage') renderHome()
  else if (key === 'Escape' && game?.state === 'driving') game.pause()
  else if (view === 'garage') {
    if (!navigateGarage(key, target)) return
  } else if (view === 'home' && isArrowKey(key)) {
    const menu = page.querySelector<HTMLElement>('.title-menu')
    if (!menu) return
    focusByArrow(menu, target, key)
  } else return

  event.preventDefault()
  event.stopPropagation()
})

applySettings()
// Cross-origin embeds can receive focus after the player interacts with the frame.
renderHome(window.self === window.top ? 'play' : null)
