import { mapHref, telHref } from '../../lib/contactLinks.ts'

export function CallLink({ phone }: { phone: string }) {
  return phone ? (
    <a className="chip-link" href={telHref(phone)}>
      電話
    </a>
  ) : null
}

export function MapLink({ address }: { address: string }) {
  return address ? (
    <a className="chip-link" href={mapHref(address)} target="_blank" rel="noreferrer">
      地圖
    </a>
  ) : null
}
