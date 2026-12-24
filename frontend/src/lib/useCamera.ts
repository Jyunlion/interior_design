import { useCallback, useEffect, useState } from 'react'

export type CameraPhase = 'starting' | 'live' | 'off'

const constraints: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } },
}

export type Camera = { phase: CameraPhase; stream: MediaStream | null; supported: boolean; restart: () => void }

export function isHandheld(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
}

function hasLiveCamera(): boolean {
  return isHandheld() && typeof navigator.mediaDevices?.getUserMedia === 'function'
}

function stop(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop())
}

export function useCamera(): Camera {
  const [supported] = useState(hasLiveCamera)
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [off, setOff] = useState(!supported)
  const [starts, setStarts] = useState(0)

  useEffect(() => {
    if (!supported) {
      return
    }
    let current: MediaStream | null = null
    let request = 0

    function close() {
      request++
      stop(current)
      current = null
      setStream(null)
    }

    async function open() {
      const mine = ++request
      try {
        const opened = await navigator.mediaDevices.getUserMedia(constraints)
        if (mine !== request) {
          stop(opened)
          return
        }
        stop(current)
        current = opened
        opened.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (current === opened) {
            close()
            setOff(true)
          }
        })
        setStream(opened)
        setOff(false)
      } catch {
        if (mine === request) {
          setOff(true)
        }
      }
    }

    function followVisibility() {
      if (document.visibilityState === 'hidden') {
        close()
      } else if (!current) {
        void open()
      }
    }

    if (document.visibilityState !== 'hidden') {
      void open()
    }
    document.addEventListener('visibilitychange', followVisibility)
    return () => {
      document.removeEventListener('visibilitychange', followVisibility)
      close()
    }
  }, [supported, starts])

  const restart = useCallback(() => {
    setOff(false)
    setStarts((count) => count + 1)
  }, [])

  const phase: CameraPhase = off ? 'off' : stream ? 'live' : 'starting'
  return { phase, stream, supported, restart }
}

export async function captureFrame(video: HTMLVideoElement, crop: { x: number; y: number; width: number; height: number }): Promise<File | null> {
  const canvas = document.createElement('canvas')
  canvas.width = crop.width
  canvas.height = crop.height
  const context = canvas.getContext('2d')
  if (!context) {
    return null
  }
  context.drawImage(video, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  return blob && new File([blob], `spot-${Date.now()}.jpg`, { type: 'image/jpeg' })
}
