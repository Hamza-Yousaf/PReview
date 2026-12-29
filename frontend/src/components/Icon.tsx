const paths = {
  analysis: 'M4 5h16M4 12h7M4 19h7M20.5 20.5 18 18M19 15.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Z',
  branch: 'M6 3v12M18 9a9 9 0 0 1-9 9M21 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  chart: 'M4 4v16h16M9 16v-4M13.5 16V8M18 16v-6',
  chevron: 'm9 6 6 6-6 6',
  commit: 'M3 12h5M16 12h5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  file: 'M14 3H5v18h14V8zM14 3v5h5M9 13h6M12 10v6M9 18h6',
  history: 'M4 4v5h5M4.5 9A8.5 8.5 0 1 1 3.5 13M12 8v5l3 2',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  text: 'M4 6h16M4 12h16M4 18h10',
}

export type IconName = keyof typeof paths

function Icon({ name, className = 'size-4' }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      strokeLinecap="round"
      className={`shrink-0 ${className}`}
    >
      <path d={paths[name]} />
    </svg>
  )
}

export default Icon
