function SiteMapLink({ address }: { address: string }) {
  if (!address) {
    return null
  }
  return (
    <a
      className="button button--secondary button--block button--large no-print"
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
      target="_blank"
      rel="noreferrer"
    >
      用地圖導航到工地
    </a>
  )
}

export default SiteMapLink
