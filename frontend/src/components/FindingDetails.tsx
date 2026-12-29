import { useParams } from 'react-router'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import type { Finding } from './Findings'
import MarkdownText from './MarkdownText'

// The colors are in index.css, so they change with the theme
const codeStyle = {
  comment: { color: 'var(--code-comment)' },
  keyword: { color: 'var(--code-keyword)' },
  string: { color: 'var(--code-string)' },
  'template-string': { color: 'var(--code-string)' },
  number: { color: 'var(--code-number)' },
  boolean: { color: 'var(--code-number)' },
  function: { color: 'var(--code-function)' },
  'class-name': { color: 'var(--code-function)' },
}

function FindingDetails(props: { finding: Finding; headCommit: string }) {
  const { finding, headCommit } = props
  const { owner, name } = useParams()

  // Using the analyzed commit keeps the line numbers right after new commits
  const path = finding.file.split('/').map(encodeURIComponent).join('/')
  let url = `https://github.com/${owner}/${name}/blob/${headCommit}/${path}`
  // A vulnerable package is not on a line
  if (!finding.package) {
    url += `#L${finding.start_line}`
    if (finding.end_line > finding.start_line) url += `-L${finding.end_line}`
  }

  return (
    <div className="mt-4 space-y-4 text-sm">
      {finding.other_messages.length > 0 && (
        <>
          <p>Other rules also reported this:</p>
          <ul className="list-disc space-y-1 pl-6">
            {finding.other_messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </>
      )}
      {finding.advisory_details && <MarkdownText text={finding.advisory_details} />}
      {finding.snippet && <Snippet finding={finding} />}
      <a href={url} target="_blank" rel="noreferrer" className="link inline-block">
        View on GitHub
      </a>
    </div>
  )
}

function Snippet({ finding }: { finding: Finding }) {
  // Older snippets have no lines before the finding
  const start = finding.snippet_start ?? finding.start_line
  const end = start + finding.snippet.split('\n').length - 1

  return (
    <>
      {/* The tabIndex lets the arrow keys scroll long lines */}
      <div role="region" aria-label="Code" tabIndex={0} className="overflow-x-auto rounded-xl bg-soft">
        <SyntaxHighlighter
          // Prism knows common extensions, and shows other code without colors
          language={finding.file.split('.').pop()}
          style={codeStyle}
          // The box around it scrolls instead
          customStyle={{
            margin: 0,
            padding: '1rem 0',
            background: 'none',
            fontFamily: 'var(--font-mono)',
            fontSize: '0.8125rem',
            overflow: 'visible',
            width: 'max-content',
            minWidth: '100%',
          }}
          showLineNumbers
          startingLineNumber={start}
          // The default gray is hard to read on the highlighted lines
          lineNumberStyle={{ color: 'var(--color-muted)' }}
          // Needed for lineProps
          wrapLines
          lineProps={(line) => ({
            className:
              line >= finding.start_line && line <= finding.end_line
                ? 'affected block bg-medium/12 px-3'
                : 'block px-3',
          })}
        >
          {finding.snippet}
        </SyntaxHighlighter>
      </div>
      {end < finding.end_line && (
        <p>The affected code continues to line {finding.end_line}.</p>
      )}
    </>
  )
}

export default FindingDetails
