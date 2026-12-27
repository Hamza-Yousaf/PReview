function LoginPage() {
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">Log in</h1>
      <p className="mb-6">PReview needs your GitHub account to read your pull requests.</p>
      <a
        href="http://localhost:8000/auth/login"
        className="rounded border border-gray-300 px-4 py-2 hover:bg-gray-100 dark:border-gray-600 dark:hover:bg-gray-800"
      >
        Log in with GitHub
      </a>
    </>
  )
}

export default LoginPage
