const signedInKey = 'signed-in'

export function probablySignedIn(): boolean {
  try {
    return localStorage.getItem(signedInKey) === '1'
  } catch {
    return false
  }
}

export function rememberSignedIn(signedIn: boolean): void {
  try {
    if (signedIn) {
      localStorage.setItem(signedInKey, '1')
    } else {
      localStorage.removeItem(signedInKey)
    }
  } catch {
    return
  }
}
