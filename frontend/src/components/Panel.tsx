import type { ReactNode } from 'react'
import Icon, { type IconName } from './Icon'

type Props = {
  title: string
  icon: IconName
  // Shown in the header, after the title
  extra?: ReactNode
  // Such as the size of the panel, or where it goes on the page
  className?: string
  children: ReactNode
}

// The box around each section of a page. All of them have the same header
function Panel({ title, icon, extra, className = '', children }: Props) {
  return (
    <section aria-label={title} className={`panel flex-col overflow-hidden ${className}`}>
      <div className="flex min-h-15 shrink-0 flex-wrap items-center gap-x-3 gap-y-2 px-5 py-3">
        <Icon name={icon} className="size-5 text-accent" />
        <h2 className="font-semibold">{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  )
}

export default Panel
