import { severities, type SeverityName } from '../severities'

function SeverityBadge({ severity }: { severity: SeverityName }) {
  const { dot, tint } = severities.find(({ name }) => name === severity)!

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${tint}`}
    >
      <span className={`size-2 rounded-full ${dot}`} />
      {severity}
    </span>
  )
}

export default SeverityBadge
