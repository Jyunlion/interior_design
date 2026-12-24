function mapUrl(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

export function CallLink({ phone }: { phone: string }) {
  return phone ? (
    <a className="chip-link" href={`tel:${phone.replace(/[^\d+]/g, '')}`}>
      電話
    </a>
  ) : null
}

export function MapLink({ address }: { address: string }) {
  return address ? (
    <a className="chip-link" href={mapUrl(address)} target="_blank" rel="noreferrer">
      地圖
    </a>
  ) : null
}
