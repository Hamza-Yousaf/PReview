export type User = {
  username: string
  name: string | null
  avatar_url: string
}

function UserMenu({ user, onLogOut }: { user: User; onLogOut: () => void }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <img src={user.avatar_url} alt="" className="size-7 rounded-full" />
      <span>{user.name ?? user.username}</span>
      <button
        type="button"
        onClick={onLogOut}
        className="ml-2 cursor-pointer rounded border border-gray-300 px-3 py-1 hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
      >
        Log out
      </button>
    </div>
  )
}

export default UserMenu
