import type { ReactNode } from 'react'

// The panel on the left of the lists
function Rail({ children }: { children: ReactNode }) {
  return <aside className="panel shrink-0 p-5 lg:w-76 lg:p-6 xl:w-84">{children}</aside>
}

export default Rail
