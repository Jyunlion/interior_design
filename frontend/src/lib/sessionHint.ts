const signedInKey = 'signed-in'

export function currentLogin(): string | null {
  try {
    return localStorage.getItem(signedInKey)
  } catch {
    return null
  }
}

export function probablySignedIn(): boolean {
  return currentLogin() !== null
}

export function rememberSignedIn(signedIn: boolean): void {
  try {
    if (!signedIn) {
      localStorage.removeItem(signedInKey)
    } else if (currentLogin() === null) {
      localStorage.setItem(signedInKey, String(Math.random()))
    }
  } catch {
    return
  }
}
