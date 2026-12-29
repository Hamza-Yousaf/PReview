// The width and indentation of each line
const lines = ['w-28', 'ml-5 w-36', 'ml-5 w-24', 'ml-10 w-32', 'ml-10 w-20', 'ml-5 w-28', 'w-16']

// Lines of code that light up one after another, shown while an analysis runs
function ReadingCode() {
  return (
    <div aria-hidden="true" className="mx-auto w-48 space-y-2.5">
      {lines.map((line, index) => (
        <div
          key={index}
          className={`reading-line h-2 rounded-full bg-line ${line}`}
          style={{ animationDelay: `${index * 0.18}s` }}
        />
      ))}
    </div>
  )
}

export default ReadingCode
