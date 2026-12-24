export const searchField = 'search-field'

export function focusSearchField(): boolean {
  const field = document.getElementById(searchField)
  field?.focus()
  return field !== null
}

export function keepKeyboardForSearch(): void {
  if (!focusSearchField()) {
    const holder = document.createElement('input')
    holder.className = 'keyboard-holder'
    holder.ariaLabel = '搜尋'
    holder.onblur = () => holder.remove()
    document.body.append(holder)
    holder.focus({ preventScroll: true })
  }
}
