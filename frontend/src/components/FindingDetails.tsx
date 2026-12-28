import { useParams } from 'react-router'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'
import type { Finding } from './Findings'
import MarkdownText from './MarkdownText'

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
    <div className="mt-2 space-y-2 text-sm">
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
      <a href={url} target="_blank" rel="noreferrer" className="underline">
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
      <div role="region" aria-label="Code" tabIndex={0} className="overflow-x-auto">
        <SyntaxHighlighter
          // Prism knows common extensions, and shows other code without colors
          language={finding.file.split('.').pop()}
          style={oneDark}
          // The box around it scrolls instead
          customStyle={{
            margin: 0,
            overflow: 'visible',
            width: 'max-content',
            minWidth: '100%',
          }}
          showLineNumbers
          startingLineNumber={start}
          // The default gray is hard to read on the highlighted lines
          lineNumberStyle={{ color: 'inherit' }}
          // Needed for lineProps
          wrapLines
          lineProps={(line) => ({
            className:
              line >= finding.start_line && line <= finding.end_line
                ? 'affected block border-l-4 border-yellow-400 bg-yellow-400/20'
                : 'block border-l-4 border-transparent',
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
