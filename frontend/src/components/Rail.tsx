import type { ReactNode } from 'react'

// The panel on the left of the lists, with the branches of the logo at the bottom
function Rail({ children }: { children: ReactNode }) {
  return (
    <aside className="panel relative shrink-0 overflow-hidden p-5 lg:w-76 lg:p-6 xl:w-84">
      <svg
        aria-hidden="true"
        viewBox="98 78 316 352"
        fill="none"
        stroke="currentColor"
        strokeWidth="36"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="absolute -right-16 -bottom-14 hidden h-80 text-accent opacity-10 lg:block"
      >
        <circle cx="158" cy="142" r="42" />
        <circle cx="158" cy="370" r="42" />
        <circle cx="354" cy="370" r="42" />
        <path d="M158 184V328M354 328V204a62 62 0 0 0 -62 -62H268M308 96L262 142L308 188" />
      </svg>
      <div className="relative">{children}</div>
    </aside>
  )
}

export default Rail
