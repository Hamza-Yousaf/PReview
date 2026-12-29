import { API_URL, type ApiError } from '../api'

// Shows what went wrong and what the user can do about it
function ErrorMessage({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  return (
    <div className="my-2">
      <p role="alert" className="text-bad">
        {error.message}
      </p>
      {error.retry && (
        <button
          type="button"
          onClick={onRetry}
          className="small-button mt-2"
        >
          Try again
        </button>
      )}
      {error.status === 401 && (
        <a href={`${API_URL}/auth/login`} className="link text-sm">
          Log in
        </a>
      )}
    </div>
  )
}

export default ErrorMessage
