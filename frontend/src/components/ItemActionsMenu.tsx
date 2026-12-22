import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'

export type ItemAction = {
  label: string
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
}

type Props = {
  label: string
  actions: ItemAction[]
  text?: string
}

function ItemActionsMenu({ label, actions, text }: Props) {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) {
      return
    }
    menuItems()[0]?.focus()
    function closeOnOutside(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', closeOnOutside)
    return () => document.removeEventListener('pointerdown', closeOnOutside)
  }, [open])

  function menuItems(): HTMLButtonElement[] {
    return Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? [])
  }

  function close(returnFocus: boolean) {
    setOpen(false)
    if (returnFocus) {
      triggerRef.current?.focus()
    }
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const enabled = menuItems()
    const current = enabled.indexOf(document.activeElement as HTMLButtonElement)
    const focusAt = (index: number) => enabled[(index + enabled.length) % enabled.length]?.focus()
    if (event.key === 'Escape') {
      event.preventDefault()
      close(true)
    } else if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusAt(current + 1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusAt(current - 1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      focusAt(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      focusAt(enabled.length - 1)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  function select(action: ItemAction) {
    close(true)
    action.onSelect()
  }

  return (
    <div ref={rootRef} className="item-menu">
      <button
        ref={triggerRef}
        type="button"
        className={text ? 'button button--secondary button--small' : 'button button--secondary item-menu__trigger'}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            setOpen(true)
          }
        }}
      >
        {text ?? '⋯'}
      </button>
      {open && (
        <div ref={menuRef} id={menuId} role="menu" aria-label={label} className="item-menu__list" onKeyDown={onMenuKeyDown}>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={`item-menu__item${action.danger ? ' item-menu__item--danger' : ''}`}
              disabled={action.disabled}
              onClick={() => select(action)}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default ItemActionsMenu
