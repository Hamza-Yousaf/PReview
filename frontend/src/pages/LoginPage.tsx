import { useSearchParams } from 'react-router'
import { API_URL } from '../api'

// The API adds one of these names to the URL when a login fails
const errors = new Map([
  ['expired', 'The login could not be verified. Please try again.'],
  ['github', 'Could not log in with GitHub. Please try again.'],
])

const screenshotText =
  'The analysis of a pull request, with its description, findings, changed files and history.'

const categories = [
  { name: 'Bugs', text: 'Code that is likely to fail or give the wrong result.' },
  { name: 'Security', text: 'Code an attacker could use, such as unsafe file access.' },
  { name: 'Dependencies', text: 'Packages with known vulnerabilities.' },
  { name: 'Complexity', text: 'Functions that are too complex to follow easily.' },
]

const imageStyle =
  'absolute top-8 left-8 w-[72rem] max-w-none rounded-xl shadow-2xl shadow-black/25 lg:top-14 lg:left-14 lg:w-[84rem]'

function LoginPage() {
  const [searchParams] = useSearchParams()
  const error = errors.get(searchParams.get('login_error') ?? '')

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto">
      <div className="grid flex-1 gap-4 lg:min-h-0 lg:grid-cols-[2fr_3fr]">
        <div className="panel flex flex-col justify-center px-6 py-10 sm:px-10 xl:px-14">
          <h1 className="mb-5 text-4xl leading-[1.12] font-semibold tracking-tight text-balance 2xl:text-5xl">
            Find the problems in a pull request before you merge it
          </h1>
          <p className="mb-8 max-w-prose text-lg text-muted">
            PReview analyzes the code before and after a GitHub pull request. It shows
            which problems the pull request introduced and which were already there.
          </p>
          {error && (
            <p role="alert" className="mb-4 font-medium text-bad">
              {error}
            </p>
          )}
          <a
            href={`${API_URL}/auth/login`}
            className="main-button w-fit px-6 py-3 text-lg"
          >
            Log in with GitHub
          </a>
          <p className="mt-4 text-sm text-muted">
            Access to your repositories is read-only.
          </p>
        </div>

        {/* The screenshot is larger than its box, so the edges are cut off */}
        <div className="relative h-80 overflow-hidden rounded-2xl bg-brand lg:h-auto">
          <img
            src="/analysis-light.png"
            alt={screenshotText}
            width={1440}
            height={900}
            className={`${imageStyle} dark:hidden`}
          />
          <img
            src="/analysis-dark.png"
            alt={screenshotText}
            width={1440}
            height={900}
            className={`${imageStyle} hidden dark:block`}
          />
        </div>
      </div>

      <section className="shrink-0">
        <h2 className="sr-only">What it finds</h2>
        <dl className="panel grid gap-x-8 gap-y-6 p-6 sm:grid-cols-2 sm:px-10 lg:grid-cols-4 xl:px-14">
          {categories.map((category) => (
            <div key={category.name}>
              <dt className="font-semibold">{category.name}</dt>
              <dd className="mt-1 text-sm text-muted">{category.text}</dd>
            </div>
          ))}
        </dl>
        <p className="pt-4 text-center text-sm text-muted">
          Works with Python, JavaScript and TypeScript.
        </p>
      </section>
    </div>
  )
}

export default LoginPage
