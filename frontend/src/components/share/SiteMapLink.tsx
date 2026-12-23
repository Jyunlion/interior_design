type Props = { address: string; tone?: 'main' | 'large' | 'small' }

const toneClasses = { main: 'button--primary button--large', large: 'button--secondary button--large', small: 'button--secondary' }

function SiteMapLink({ address, tone = 'large' }: Props) {
  if (!address) {
    return null
  }
  return (
    <a
      className={`button button--block ${toneClasses[tone]} no-print`}
      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}
      target="_blank"
      rel="noreferrer"
    >
      用地圖導航到工地
    </a>
  )
}

export default SiteMapLink
