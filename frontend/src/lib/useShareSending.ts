import { useState } from 'react'
import { markLinkSent, takeBackLinkSent } from './sentLinks.ts'
import { copyText, lineShareUrl, messageWithLink, shareUrlAt } from './share.ts'
import { useNothingUnsaved } from './unsavedEdits.ts'

type Sending = { token?: string; place?: string; link?: string; message: string; tracked?: boolean; sentElsewhere?: string | null; onShared?: () => void }

export function useShareSending({ token, place = '', link, message, tracked = true, sentElsewhere, onShared }: Sending) {
  const [copiedMessage, setCopiedMessage] = useState('')
  const [sentHere, setSentHere] = useState({ message: '', at: '' })
  const nothingUnsaved = useNothingUnsaved()
  const fullMessage = token ? messageWithLink(message, token, place) : message

  function markShared() {
    setSentHere({ message: fullMessage, at: new Date().toISOString() })
    if (token && tracked) {
      markLinkSent(token)
    }
    onShared?.()
  }

  async function takeBack() {
    if (token && tracked) {
      await takeBackLinkSent(token)
    }
    setSentHere({ message: '', at: '' })
  }

  async function copy() {
    if (!nothingUnsaved()) {
      return
    }
    const done = await copyText(fullMessage)
    setCopiedMessage(done ? fullMessage : '')
    if (done) {
      markShared()
    }
  }

  return {
    url: link ?? (token ? shareUrlAt(token, place) : ''),
    lineUrl: lineShareUrl(fullMessage),
    copied: copiedMessage === fullMessage,
    sentAt: sentElsewhere ?? (sentHere.message === fullMessage ? sentHere.at : ''),
    onLine: (event: Parameters<typeof nothingUnsaved>[0]) => void (nothingUnsaved(event) && markShared()),
    copy: () => void copy(),
    takeBack,
  }
}
