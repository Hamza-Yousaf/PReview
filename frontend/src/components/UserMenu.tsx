export type User = {
  username: string
  name: string | null
  avatar_url: string
}

function UserMenu({ user, onLogOut }: { user: User; onLogOut: () => void }) {
  return (
    <div className="flex items-center gap-1 text-sm sm:gap-3">
      <img src={user.avatar_url} alt="" className="size-8 shrink-0 rounded-full" />
      {/* Small screens have no room for the name, but screen readers still say it */}
      <span className="sr-only lg:not-sr-only">{user.name ?? user.username}</span>
      <button
        type="button"
        onClick={onLogOut}
        className="cursor-pointer rounded-lg px-3 py-1.5 whitespace-nowrap text-muted transition-colors hover:bg-ink/8 hover:text-ink"
      >
        Log out
      </button>
    </div>
  )
}

export default UserMenu
