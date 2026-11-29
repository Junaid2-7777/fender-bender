import { actionLabels, displayKey } from './settings'
import type { Action, SaveData, Settings } from './settings'
import type { Assistance, FamilyMeta, ScenarioMeta, VehicleClass } from './scenario-types'
import { lockReason, nextUnfinished } from './progress'

export const classInfo = {
  car: { name: 'Car', note: 'Tight bays and curbside gaps', detail: 'Thread city curbs, tight bays, and narrow corners.' },
  suv: { name: 'SUV', note: 'Wide turns and low ceilings', detail: 'Read the bigger footprint before you commit.' },
  truck: { name: 'Truck + trailer', note: 'Reverse and place a trailer', detail: 'Put two bodies exactly where they need to go.' },
} as const

export const assistanceInfo: Record<Assistance, { title: string; note: string; letter: string }> = {
  guided: { title: 'Guided', note: 'Live coaching', letter: 'A' },
  hint: { title: 'On Demand', note: 'Hints at your request', letter: 'B' },
  solo: { title: 'Solo', note: 'Drive independently', letter: 'C' },
}

const escaped: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function safe(text: string | number): string {
  return String(text).replace(/[&<>"']/g, glyph => escaped[glyph])
}

export function button(action: string, text: string, options: { primary?: boolean; extra?: string; id?: string } = {}): string {
  const { primary, extra = '', id } = options
  return `<button type="button" class="button ${primary ? 'button--primary' : ''}" data-action="${action}" ${id ? `id="${id}"` : ''} ${extra}>${text}</button>`
}

export function home(save: SaveData): string {
  const completed = Object.keys(save.done).length
  return `
    <main class="title-screen" aria-labelledby="title">
      <div class="title-art" aria-hidden="true"></div>
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="title-content">
        <div class="roadmark" aria-hidden="true"><i></i><i></i><i></i></div>
        <h1 id="title" class="wordmark"><span>Fender</span><span>Bender</span></h1>
        <p class="title-copy">A miniature driving game about getting into tight spots and back out.</p>
        <nav class="title-menu" aria-label="Main menu">
          ${button('play', '<span class="play-glyph" aria-hidden="true"></span> Play', { primary: true, id: 'play-button' })}
          <div class="title-aux">
            ${button('options', 'Options')}
            ${button('credits', 'Credits')}
          </div>
        </nav>
        <div class="title-foot"><span>3 vehicle classes</span><span class="bullet-dot" aria-hidden="true"></span><span id="title-progress">${completed ? `${completed} of 90 jobs complete` : '90 driving jobs'}</span></div>
      </div>
    </main>
  `
}

export function garage(mode: VehicleClass, selected: string, all: FamilyMeta[], save: SaveData, note: string): string {
  const families = all.filter(family => family.mode === mode)
  const family = families.find(item => item.id === selected) ?? families[0]
  const next = nextUnfinished(families, save)
  const doneCount = families.flatMap(item => item.variants).filter(item => save.done[item.id]).length
  const continueJob = doneCount && next && next.family !== family.id
    ? button('continue', 'Continue', { extra: `data-key="${safe(next.id)}" aria-label="Continue at ${safe(next.place)}"` })
    : ''
  const openFamilies = families.filter(item => !lockReason(item.variants[0], families, save)).length
  const modeLabels = (Object.keys(classInfo) as VehicleClass[]).map(key => {
    const info = classInfo[key]
    const active = mode === key
    const jobs = all.filter(candidate => candidate.mode === key).flatMap(candidate => candidate.variants)
    const count = jobs.filter(job => save.done[job.id]).length
    const portrait = import.meta.env.BASE_URL + 'art/vehicle-' + key + '.webp'
    return `<button type="button" class="class-card class-card--${key}" data-action="class" data-key="${key}" id="vehicle-tab-${key}" role="tab" aria-selected="${active}" aria-controls="vehicle-panel" tabindex="${active ? 0 : -1}" aria-label="${info.name}, ${count} of ${jobs.length} jobs complete" aria-describedby="class-note-${key}">
      <span class="class-card__name">${info.name}</span>
      <span class="class-card__detail" id="class-note-${key}">${info.note}</span>
      <span class="class-card__progress">${count}/${jobs.length}</span>
      <img class="class-card__portrait" src="${safe(portrait)}" width="416" height="216" decoding="async" alt="">
    </button>`
  }).join('')
  const familyButtons = families.map((item, index) => {
    const done = item.variants.filter(variant => save.done[variant.id]).length
    const locked = !!lockReason(item.variants[0], families, save)
    const active = family.id === item.id
    return `<button type="button" class="family-row" data-action="family" data-key="${safe(item.id)}" data-locked="${locked}" id="maneuver-tab-${safe(item.id)}" role="tab" aria-selected="${active}" aria-controls="family-detail" tabindex="${active ? 0 : -1}">
      <span class="family-number">${String(index + 1).padStart(2, '0')}</span>
      <span class="family-name">${safe(item.title)}</span>
      <span class="family-state">${locked ? 'Locked' : `${done}/3`}</span>
    </button>`
  }).join('')
  const variantButtons = family.variants.map(item => {
    const info = assistanceInfo[item.assistance]
    const why = lockReason(item, families, save)
    const result = save.done[item.id]
    const progress = result?.clean ? 'Clean' : result ? 'Complete' : why ? 'Locked' : 'Play'
    const preview = import.meta.env.BASE_URL + 'art/jobs/' + item.id.toLowerCase() + '.webp'
    const label = `${info.title}, ${item.place}${why ? `. ${why}` : result ? `. ${progress}, replay job` : ''}`
    return `<button type="button" class="work-order theme-${item.theme}" data-action="scenario" data-key="${safe(item.id)}" data-progress="${progress.toLowerCase()}" aria-disabled="${!!why}" aria-label="${safe(label)}">
      <span class="work-order__sign" aria-hidden="true">${info.letter}</span>
      <img class="work-order__preview" src="${safe(preview)}" width="360" height="203" loading="lazy" decoding="async" alt="">
      <span class="work-order__content">
        <strong>${safe(item.place || item.title)}</strong>
        <small>${info.title}${why ? ` · ${safe(why)}` : `<span class="work-order__note"> · ${info.note}</span>`}</small>
      </span>
      <span class="work-order__state">${progress}${why || result ? '' : '<i class="action-chevron" aria-hidden="true"></i>'}</span>
    </button>`
  }).join('')
  return `
    <main class="garage" aria-labelledby="garage-title">
      <header class="garage-head">
        ${button('home', 'Main menu', { id: 'garage-back' })}
        <h1 id="garage-title">Choose a job</h1>
        <div class="garage-actions">${continueJob}${button('options', 'Options')}</div>
      </header>
      <div class="class-strip" role="tablist" aria-label="Vehicle classes">${modeLabels}</div>
      <div class="garage-body" id="vehicle-panel" role="tabpanel" aria-labelledby="vehicle-tab-${mode}">
        <div class="family-browser">
          <div class="family-browser__header"><h2 id="maneuvers-heading">Maneuvers</h2><span>${openFamilies} of ${families.length} open</span></div>
          <div class="family-list" data-mode="${mode}" role="tablist" aria-labelledby="maneuvers-heading" aria-orientation="vertical">${familyButtons}</div>
        </div>
        <section class="family-detail" id="family-detail" data-key="family-detail" role="tabpanel" aria-labelledby="maneuver-tab-${safe(family.id)}" tabindex="0">
          <div class="family-heading-row">
            <h2 id="family-heading">${safe(family.title)}</h2>
            <p class="mono family-id" aria-label="Job family ${safe(family.id)}">${safe(family.id)}</p>
          </div>
          <p class="family-description">${safe(family.description || classInfo[mode].detail)}</p>
          <div class="work-orders">${variantButtons}</div>
          <p class="garage-note" role="status">${safe(note)}</p>
        </section>
      </div>
    </main>
  `
}

function toggle(key: keyof Settings, label: string, on: boolean): string {
  return `<label class="setting-toggle"><span>${label}</span><input type="checkbox" data-setting="${key}" ${on ? 'checked' : ''}></label>`
}

function slider(key: 'music' | 'effects' | 'ui', label: string, value: number): string {
  const percent = Math.round(value * 100)
  return `<label class="setting-slider"><span>${label}</span><input type="range" min="0" max="100" value="${percent}" aria-valuetext="${percent}%" data-setting="${key}"><output aria-hidden="true">${percent}%</output></label>`
}

export function options(settings: Settings, available: boolean): string {
  return `
    <div class="modal-heading"><h2 id="dialog-title">Options</h2>${button('close', 'Done', { primary: true })}</div>
    <div class="options-grid">
      <section aria-labelledby="display-options" class="setting-section">
        <h3 id="display-options">Display</h3>
        <label class="setting-row"><span>Graphics</span><select data-setting="graphics">
          ${(['auto', 'low', 'medium', 'high'] as const).map(value => `<option value="${value}" ${value === settings.graphics ? 'selected' : ''}>${value[0].toUpperCase() + value.slice(1)}</option>`).join('')}
        </select></label>
        ${toggle('highContrast', 'High-contrast markings', settings.highContrast)}
        ${toggle('reducedMotion', 'Reduce motion', settings.reducedMotion)}
        ${toggle('largeText', 'Larger text', settings.largeText)}
        ${button('fullscreen', document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen')}
      </section>
      <section aria-labelledby="audio-options" class="setting-section">
        <h3 id="audio-options">Audio</h3>
        ${toggle('mute', 'Mute all audio', settings.mute)}
        ${slider('music', 'Music', settings.music)}
        ${slider('effects', 'Driving', settings.effects)}
        ${slider('ui', 'Interface', settings.ui)}
      </section>
      <section aria-labelledby="control-options" class="setting-section">
        <h3 id="control-options">Controls</h3>
        ${toggle('swapThumbs', 'Swap touch control sides', settings.swapThumbs)}
        ${button('bindings', 'Keyboard bindings')}
      </section>
      <section aria-labelledby="save-options" class="setting-section">
        <h3 id="save-options">Progress</h3>
        <p>${available ? 'Saved on this device.' : 'Storage is unavailable. Progress can only last until this tab closes.'}</p>
        ${button('clear-progress', 'Reset progress')}
      </section>
    </div>
  `
}

export function bindings(settings: Settings, waiting?: Action, message = ''): string {
  const actions = Object.keys(actionLabels) as Action[]
  const instructions = waiting
    ? 'Press the new key. Escape cancels. Tab leaves the action.'
    : 'Choose an action, then press a key. The four arrow keys also work with default steering and movement.'
  return `
    <div class="modal-heading"><h2 id="dialog-title">Keyboard bindings</h2>${button('options', 'Back')}</div>
    <p>${instructions}</p>
    <div class="binding-list">
      ${actions.map(action => {
        const name = actionLabels[action]
        const key = displayKey(settings.keys[action])
        const capturing = waiting === action
        const label = capturing ? `Press a key for ${name}. Current key ${key}. Escape cancels.` : `Change ${name}, currently ${key}`
        return `<div class="setting-row"><span>${name}</span>${button('rebind', capturing ? 'Press a key…' : safe(key), {
          extra: `data-key="${action}" aria-label="${safe(label)}"`,
        })}</div>`
      }).join('')}
    </div>
    <p class="garage-note" role="status">${safe(message)}</p>
    ${button('reset-bindings', 'Restore defaults')}
  `
}

export function drivingControls(settings: Settings, touch: boolean): string {
  if (touch) return `<dl class="driving-controls">
    <div><dt>Steer</dt><dd>Hold either arrow</dd></div>
    <div><dt>Move</dt><dd>Hold D or R</dd></div>
    <div><dt>Brake</dt><dd>Hold Stop</dd></div>
    <div><dt>Crawl</dt><dd>Tap Slow</dd></div>
  </dl>`
  const key = (action: Action) => `<kbd>${safe(displayKey(settings.keys[action]))}</kbd>`
  return `<dl class="driving-controls">
    <div><dt>Steer</dt><dd>${key('left')} ${key('right')}</dd></div>
    <div><dt>Move</dt><dd>${key('forward')} ${key('reverse')}</dd></div>
    <div><dt>Brake</dt><dd>${key('brake')}</dd></div>
    <div><dt>Crawl (hold)</dt><dd>${key('precision')}</dd></div>
  </dl>`
}

export function gameScreen(scenario: ScenarioMeta, settings: Settings): string {
  const assist = assistanceInfo[scenario.assistance]
  const key = (action: Action) => `<kbd data-driving-key="${action}">${safe(displayKey(settings.keys[action]))}</kbd>`
  return `
    <main class="game-screen" aria-label="Driving area">
      <div id="world"></div>
      <span id="vehicle-marker" class="vehicle-marker" aria-hidden="true" hidden>You</span>
      <header class="game-header">
        <div class="game-job"><span class="job-id">${safe(scenario.id)}</span><div><strong>${safe(scenario.place)}</strong><small>${assist.title} · ${classInfo[scenario.mode].name}</small></div></div>
        <div class="game-actions">
          ${scenario.assistance === 'hint' ? button('hint', '<span class="bulb" aria-hidden="true"></span><span class="hint-label">Hint</span>', { id: 'hint-button', extra: 'aria-label="Hint" aria-pressed="false"' }) : ''}
          ${button('overview', 'Overview', { id: 'overview-button', extra: 'aria-pressed="false"' })}
          ${button('pause', 'Pause', { id: 'pause-button' })}
        </div>
      </header>
      <div class="objective-card">
        <div class="objective-line"><span class="objective-tag">Objective</span><span id="hud-step"></span></div>
        <p id="hud-goal">${safe(scenario.objective)}</p>
        <p id="hud-status" role="status"></p>
      </div>
      <aside id="guide" class="guide" hidden aria-label="Driving guidance">
        <div><strong id="guide-title"></strong><button id="guide-dismiss" type="button" data-action="dismiss-guide" aria-label="Hide guidance">×</button></div>
        <p id="guide-copy" aria-live="polite"></p>
      </aside>
      ${scenario.assistance === 'guided' ? button('coach', 'Coach', { id: 'coach-button', extra: 'hidden' }) : ''}
      <div id="contact" class="contact" hidden>
        <p id="contact-text" role="status"></p>${button('replay', 'Replay contact')}
      </div>
      <div class="drive-hud">
        <div class="transmission" role="group" aria-label="Stopped"><span data-gear="reverse">R</span><span data-gear="neutral" class="is-active">N</span><span data-gear="forward">D</span></div>
        <span id="speed" class="mono" aria-hidden="true">0 km/h</span>
        <span id="precision-status" class="precision-status" hidden>Precision</span><span id="brake-status" class="brake-status" hidden>Braking</span>
      </div>
      <div class="key-help" aria-hidden="true"><span>${key('left')} ${key('right')} Steer</span><span>${key('forward')} ${key('reverse')} Drive</span><span>${key('brake')} Brake</span><span>${key('precision')} Slow</span></div>
      <div class="touch-controls" aria-label="Touch driving">
        <div class="touch-steering">
          <button type="button" data-hold="left" aria-label="Steer left">←</button>
          <button type="button" data-hold="right" aria-label="Steer right">→</button>
        </div>
        <div class="touch-motion">
          <button type="button" data-action="precision" aria-pressed="false" aria-label="Toggle precision speed">Slow</button>
          <button type="button" data-hold="reverse" aria-label="Hold to reverse">R</button>
          <button type="button" data-hold="brake" aria-label="Hold to brake">Stop</button>
          <button type="button" data-hold="forward" aria-label="Hold to drive forward">D</button>
        </div>
      </div>
    </main>
  `
}
