import { actionLabels, displayKey } from './settings'
import type { Action, SaveData, Settings } from './settings'
import type { Assistance, FamilyMeta, ScenarioMeta, VehicleClass } from './scenario-types'

export const classInfo = {
  car: { name: 'Car', number: '01', code: 'C', note: 'Approach, turn-in, and placement', detail: 'Thread city curbs, tight bays, and narrow corners.' },
  suv: { name: 'SUV', number: '02', code: 'S', note: 'Width, front swing, and height', detail: 'Read the bigger footprint before you commit.' },
  truck: { name: 'Truck + trailer', number: '03', code: 'T', note: 'Hitch angle, off-tracking, and recovery', detail: 'Put two bodies exactly where they need to go.' },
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
          ${button('play', '<span class="play-glyph" aria-hidden="true"></span> Play <span class="button-arrow" aria-hidden="true">↗</span>', { primary: true, id: 'play-button' })}
          <div class="title-aux">
            ${button('options', 'Options')}
            ${button('credits', 'Credits')}
          </div>
        </nav>
        <div class="title-foot"><span>3 vehicle classes</span><span class="bullet-dot" aria-hidden="true"></span><span>${completed ? `${completed} of 90 jobs complete` : '90 driving jobs'}</span></div>
      </div>
      <div class="title-coordinate" aria-hidden="true"><span></span><span></span><span></span></div>
    </main>
  `
}

export function lockReason(item: ScenarioMeta, families: FamilyMeta[], save: SaveData): string {
  const family = families.find(candidate => candidate.id === item.family)
  if (!family) return 'This job is unavailable'
  const variant = family.variants.findIndex(candidate => candidate.id === item.id)
  if (save.done[item.id]) return ''
  const position = families.indexOf(family)
  if (variant > 0 && !save.done[family.variants[variant - 1]?.id]) {
    return variant === 1 ? 'Complete Guided first' : 'Complete On Demand first'
  }
  if (position > 0 && !save.done[families[position - 1].variants[1]?.id]) return 'Complete the previous family’s On Demand job'
  return ''
}

export function garage(mode: VehicleClass, selected: string, all: FamilyMeta[], save: SaveData, note: string): string {
  const families = all.filter(family => family.mode === mode)
  const family = families.find(item => item.id === selected) ?? families[0]
  const modeLabels = (Object.keys(classInfo) as VehicleClass[]).map(key => {
    const value = classInfo[key]
    const count = all.filter(candidate => candidate.mode === key).flatMap(candidate => candidate.variants)
      .filter(variant => save.done[variant.id]).length
    return `<button type="button" class="class-card class-card--${key}" data-action="class" data-key="${key}" aria-pressed="${mode === key}">
      <span class="class-track" aria-hidden="true"></span>
      <span class="class-card__name">${value.name}</span><span class="class-card__progress">${count}/30</span>
      <span class="class-card__detail">${value.note}</span>
    </button>`
  }).join('')
  const familyButtons = families.map((item, index) => {
    const done = item.variants.filter(variant => save.done[variant.id]).length
    const locked = !!lockReason(item.variants[0], families, save)
    return `<button type="button" class="family-row" data-action="family" data-key="${safe(item.id)}" aria-pressed="${family.id === item.id}">
      <span class="family-number">${String(index + 1).padStart(2, '0')}</span>
      <span class="family-name">${safe(item.title)}</span>
      <span class="family-state">${locked ? 'Locked' : `${done}/3`}</span>
    </button>`
  }).join('')
  const variantButtons = family.variants.map(item => {
    const info = assistanceInfo[item.assistance]
    const why = lockReason(item, families, save)
    const result = save.done[item.id]
    return `<button type="button" class="work-order theme-${item.theme}" data-action="scenario" data-key="${safe(item.id)}" aria-disabled="${!!why}" aria-label="${safe(`${info.title}, ${item.place}${why ? `. ${why}` : ''}`)}">
      <span class="work-order__sign" aria-hidden="true">${info.letter}</span>
      <span class="work-order__content">
        <strong>${info.title}</strong><span>${safe(item.place || item.title)}</span>
        <small>${safe(why || info.note)}</small>
      </span>
      <span class="work-order__state">${result?.clean ? 'Clean' : result ? 'Complete' : why ? 'Locked' : 'Play ↗'}</span>
    </button>`
  }).join('')
  return `
    <main class="garage" aria-labelledby="garage-title">
      <header class="garage-head">
        ${button('home', '← Main menu', { id: 'garage-back' })}
        <h1 id="garage-title">Choose a job</h1>
        ${button('options', 'Options')}
      </header>
      <section class="class-strip" aria-label="Vehicle classes">${modeLabels}</section>
      <div class="garage-body">
        <nav class="family-list" aria-label="Maneuvers">${familyButtons}</nav>
        <section class="family-detail" aria-labelledby="family-heading">
          <p class="mono family-id">${safe(family.id)} <span aria-hidden="true">/</span> ${classInfo[mode].name}</p>
          <h2 id="family-heading">${safe(family.title)}</h2>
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
  return `<label class="setting-slider"><span>${label}</span><input type="range" min="0" max="100" value="${Math.round(value * 100)}" data-setting="${key}"><output>${Math.round(value * 100)}%</output></label>`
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
  return `
    <div class="modal-heading"><h2 id="dialog-title">Keyboard bindings</h2>${button('options', 'Back')}</div>
    <p>Choose an action, then press a key. The four arrow keys also work with default steering and movement.</p>
    <div class="binding-list">
      ${actions.map(action => `<div class="setting-row"><span>${actionLabels[action]}</span>${button('rebind', waiting === action ? 'Press a key…' : safe(displayKey(settings.keys[action])), { extra: `data-key="${action}" aria-label="Change ${actionLabels[action]}"` })}</div>`).join('')}
    </div>
    <p class="garage-note" role="status">${safe(message)}</p>
    ${button('reset-bindings', 'Restore defaults')}
  `
}

export function gameScreen(scenario: ScenarioMeta, settings: Settings): string {
  const assist = assistanceInfo[scenario.assistance]
  return `
    <main class="game-screen" aria-label="Driving area">
      <div id="world"></div>
      <header class="game-header">
        <div class="game-job"><span class="job-id">${safe(scenario.id)}</span><div><strong>${safe(scenario.place)}</strong><small>${assist.title} · ${classInfo[scenario.mode].name}</small></div></div>
        <div class="game-actions">
          ${scenario.assistance === 'hint' ? button('hint', '<span class="bulb" aria-hidden="true"></span> Hint', { id: 'hint-button', extra: 'aria-pressed="false"' }) : ''}
          ${button('overview', 'Overview', { id: 'overview-button', extra: 'aria-pressed="false"' })}
          ${button('pause', 'Pause', { id: 'pause-button' })}
        </div>
      </header>
      <div class="objective-card">
        <span class="objective-tag">Objective</span>
        <p id="hud-goal">${safe(scenario.objective)}</p>
        <p id="hud-status" role="status"></p>
      </div>
      <aside id="guide" class="guide" hidden aria-label="Driving guidance">
        <div><strong id="guide-title"></strong><button id="guide-dismiss" type="button" data-action="dismiss-guide" aria-label="Hide guidance">×</button></div>
        <p id="guide-copy"></p>
      </aside>
      ${scenario.assistance === 'guided' ? button('coach', 'Coach', { id: 'coach-button', extra: 'hidden' }) : ''}
      <div id="contact" class="contact" hidden>
        <p id="contact-text" role="status"></p>${button('replay', 'Replay contact')}
      </div>
      <div class="drive-hud">
        <div class="transmission" aria-label="Direction"><span data-gear="reverse">R</span><span data-gear="neutral" class="is-active">N</span><span data-gear="forward">D</span></div>
        <span id="speed" class="mono" aria-hidden="true">0 km/h</span>
        <span id="precision-status" class="precision-status" hidden>Precision</span><span id="brake-status" class="brake-status" hidden>Braking</span>
      </div>
      <div class="key-help" aria-hidden="true"><span><kbd>${safe(displayKey(settings.keys.left))}</kbd> <kbd>${safe(displayKey(settings.keys.right))}</kbd> Steer</span><span><kbd>${safe(displayKey(settings.keys.forward))}</kbd> <kbd>${safe(displayKey(settings.keys.reverse))}</kbd> Drive</span><span><kbd>${safe(displayKey(settings.keys.brake))}</kbd> Brake</span></div>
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
