import { useEffect, useState } from 'react'

type User = {
  username: string
  name: string | null
  avatar_url: string
}

function Login() {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // The session cookie is only sent to the API with this option
    fetch('http://localhost:8000/auth/me', { credentials: 'include' })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => setUser(data))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return null

  if (!user) {
    return (
      <a
        href="http://localhost:8000/auth/login"
        className="rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
      >
        Log in with GitHub
      </a>
    )
  }

  return (
    <div className="flex items-center gap-2 text-sm">
      <img src={user.avatar_url} alt="" className="size-7 rounded-full" />
      <span>{user.name ?? user.username}</span>
    </div>
  )
}

export default Login
