import LineBrowserHint from './LineBrowserHint.tsx'

function AddToCalendarLink({ href, label }: { href: string; label?: string }) {
  return (
    <>
      <a className="button button--secondary button--small add-to-calendar no-print" href={href} aria-label={label}>
        加入行事曆
      </a>
      <LineBrowserHint />
    </>
  )
}

export default AddToCalendarLink
