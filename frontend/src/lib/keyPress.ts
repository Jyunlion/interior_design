export type KeyPress = { key: string; altKey?: boolean; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; isComposing?: boolean; keyCode?: number }

const keyCodeWhileComposing = 229

export function isComposing({ isComposing: composing, keyCode }: Pick<KeyPress, 'isComposing' | 'keyCode'>): boolean {
  return composing === true || keyCode === keyCodeWhileComposing
}
