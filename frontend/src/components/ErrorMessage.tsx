import { API_URL, type ApiError } from '../api'

// Shows what went wrong and what the user can do about it
function ErrorMessage({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <div className="my-2">
      <p role="alert">{error.message}</p>
      {error.retry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 cursor-pointer rounded border border-gray-300 px-3 py-1 text-sm hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
        >
          Try again
        </button>
      )}
      {error.status === 401 && (
        <a href={`${API_URL}/auth/login`} className="text-sm underline">
          Log in
        </a>
      )}
    </div>
  )
}

export default ErrorMessage
