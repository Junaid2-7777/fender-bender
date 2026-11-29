const arrowKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const

type ArrowKey = typeof arrowKeys[number]

export function isArrowKey(key: string): key is ArrowKey {
  return arrowKeys.some(arrow => arrow === key)
}

export function focusByArrow(container: HTMLElement, active: Element | null, key: ArrowKey): void {
  const controls = Array.from(container.querySelectorAll<HTMLElement>('button:enabled, a[href], input:enabled, select:enabled'))
    .filter(control => control.getClientRects().length && getComputedStyle(control).visibility === 'visible')
  if (!controls.length) return
  const index = controls.findIndex(control => control === active)
  const forward = key === 'ArrowRight' || key === 'ArrowDown'
  if (index < 0) {
    controls[forward ? 0 : controls.length - 1].focus()
    return
  }

  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
  const origin = controls[index].getBoundingClientRect()
  let nearest: HTMLElement | undefined
  let best = Infinity
  for (const control of controls) {
    if (control === active) continue
    const box = control.getBoundingClientRect()
    const centerX = box.x + box.width / 2 - origin.x - origin.width / 2
    const centerY = box.y + box.height / 2 - origin.y - origin.height / 2
    const ahead = (horizontal ? centerX : centerY) * (forward ? 1 : -1)
    const across = Math.abs(horizontal ? centerY : centerX)
    if (ahead < 1 || across > ahead * 2) continue
    const score = ahead + across * 2
    if (score < best) {
      best = score
      nearest = control
    }
  }

  const fallback = (index + (forward ? 1 : -1) + controls.length) % controls.length
  const destination = nearest ?? controls[fallback]
  destination.focus()
}
