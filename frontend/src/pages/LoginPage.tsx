import { useSearchParams } from 'react-router'
import { API_URL } from '../api'

// The API adds one of these names to the URL when a login fails
const errors = new Map([
  ['expired', 'The login could not be verified. Please try again.'],
  ['github', 'Could not log in with GitHub. Please try again.'],
])

function LoginPage() {
  const [searchParams] = useSearchParams()
  const error = errors.get(searchParams.get('login_error') ?? '')

  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Log in</h1>
      {error && (
        <p role="alert" className="mb-4">
          {error}
        </p>
      )}
      <p className="mb-6">PReview needs your GitHub account to read your pull requests.</p>
      <a
        href={`${API_URL}/auth/login`}
        className="rounded border border-gray-300 px-4 py-2 hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
      >
        Log in with GitHub
      </a>
    </>
  )
}

export default LoginPage
