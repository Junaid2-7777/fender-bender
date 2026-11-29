export type ViewportIssue = 'portrait' | 'small' | ''

export function viewportIssue(width: number, height: number): ViewportIssue {
  if (width <= height) return 'portrait'
  return width < 480 || height < 250 ? 'small' : ''
}
