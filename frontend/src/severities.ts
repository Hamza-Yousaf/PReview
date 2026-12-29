export type SeverityName = 'Critical' | 'High' | 'Medium' | 'Low'

// Most serious first. The colors are in index.css
export const severities = [
  { name: 'Critical', color: 'var(--color-critical)', dot: 'bg-critical', tint: 'bg-critical/12' },
  { name: 'High', color: 'var(--color-high)', dot: 'bg-high', tint: 'bg-high/12' },
  { name: 'Medium', color: 'var(--color-medium)', dot: 'bg-medium', tint: 'bg-medium/14' },
  { name: 'Low', color: 'var(--color-low)', dot: 'bg-low', tint: 'bg-low/14' },
] as const
