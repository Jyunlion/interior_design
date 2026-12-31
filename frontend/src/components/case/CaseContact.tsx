import type { ReactNode } from 'react'
import { mapHref, telHref } from '../../lib/contactLinks.ts'
import { OutlineIcon } from '../NavIcon.tsx'

const phoneShape = { body: 'M4.2 4h4.4l1.8 4.8-2.3 1.7a12 12 0 0 0 5.4 5.4l1.7-2.3 4.8 1.8v4.4c-8.6.8-16.6-7.2-15.8-15.8z' }
const mapShape = { body: 'M12 21s-7-6.3-7-11.2a7 7 0 0 1 14 0C19 14.7 12 21 12 21z', detail: 'M12 12.3a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z' }

type LinkProps = { href: string; name: string; icon?: ReactNode; newTab?: boolean }

function ContactLink({ href, name, icon, newTab = false }: LinkProps) {
  return (
    <a className={icon ? 'icon-link' : 'chip-link'} href={href} aria-label={icon ? name : undefined} {...(newTab && { target: '_blank', rel: 'noreferrer' })}>
      {icon || name}
    </a>
  )
}

export function CallLink({ phone, asIcon = false }: { phone: string; asIcon?: boolean }) {
  return phone ? <ContactLink href={telHref(phone)} name="電話" icon={asIcon && <OutlineIcon {...phoneShape} />} /> : null
}

export function MapLink({ address, asIcon = false }: { address: string; asIcon?: boolean }) {
  return address ? <ContactLink href={mapHref(address)} name="地圖" icon={asIcon && <OutlineIcon {...mapShape} />} newTab /> : null
}
