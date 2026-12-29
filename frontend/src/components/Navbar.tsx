import { Link, useMatch } from 'react-router'
import Icon from './Icon'
import UserMenu, { type User } from './UserMenu'

type Props = {
  user: User | null
  dark: boolean
  onChangeTheme: () => void
  onLogOut: () => void
}

function Navbar({ user, dark, onChangeTheme, onLogOut }: Props) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-3 px-4 sm:px-6">
      <Link to="/" className="flex shrink-0 items-center gap-2.5 text-lg font-bold tracking-tight">
        <img src="/logo.svg" alt="" className="size-8" />
        {/* Small screens need the room for the path */}
        <span className={user ? 'sr-only sm:not-sr-only' : ''}>PReview</span>
      </Link>
      {user && <Path />}
      <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-3">
        <button
          type="button"
          onClick={onChangeTheme}
          title={dark ? 'Light mode' : 'Dark mode'}
          className="cursor-pointer rounded-lg p-2 text-muted transition-colors hover:bg-ink/8 hover:text-ink"
        >
          <span className="sr-only">{dark ? 'Light mode' : 'Dark mode'}</span>
          <Icon name={dark ? 'sun' : 'moon'} className="size-5" />
        </button>
        {user && <UserMenu user={user} onLogOut={onLogOut} />}
      </div>
    </header>
  )
}

// Where the user is, such as Repositories / website / #5
function Path() {
  const repo = useMatch('/repos/:owner/:name/*')?.params
  const pull = useMatch('/repos/:owner/:name/pulls/:number/*')?.params
  const steps = [{ to: '/', label: 'Repositories' }]
  if (repo) steps.push({ to: `/repos/${repo.owner}/${repo.name}`, label: repo.name! })
  if (repo && pull) {
    steps.push({
      to: `/repos/${repo.owner}/${repo.name}/pulls/${pull.number}`,
      label: `#${pull.number}`,
    })
  }

  return (
    <nav aria-label="Path" className="flex min-w-0 items-center gap-1 text-sm sm:ml-3">
      {steps.map((step, index) => (
        <span
          key={step.to}
          // The last steps matter most, so the first one goes on small screens
          className={`min-w-0 items-center gap-1 ${
            index < steps.length - 1 ? 'hidden sm:flex' : 'flex'
          }`}
        >
          {index > 0 && <span className="hidden text-muted sm:inline">/</span>}
          <Link
            to={step.to}
            aria-current={index === steps.length - 1 ? 'page' : undefined}
            className="truncate rounded-lg px-2 py-1.5 text-muted transition-colors hover:bg-ink/8 hover:text-ink aria-[current=page]:font-semibold aria-[current=page]:text-ink"
          >
            {step.label}
          </Link>
        </span>
      ))}
    </nav>
  )
}

export default Navbar
