import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

function MarkdownText({ text }: { text: string }) {
  return (
    <div className="markdown">
      {/* The text comes from other people, so HTML in it is never rendered */}
      <Markdown remarkPlugins={[remarkGfm]} skipHtml>
        {text}
      </Markdown>
    </div>
  )
}

export default MarkdownText
