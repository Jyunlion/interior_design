import { useState } from 'react'

const worksOffline = /^\/(?:$|crews$|site-visit$|cases\/(?:new|\d+)\/?$|cases\/\d+\/(?:outlets|lights|doors|aircons|cabinets|surfaces|measurements|site-logs\/new|site-visit|showroom|spots)(?:\/|$))/

export function needsNetwork(pathname: string): boolean {
  return !worksOffline.test(pathname)
}

export function useNeedsNetwork(pathname: string, online: boolean): boolean {
  const arrive = () => ({ pathname, blocked: !online && needsNetwork(pathname) })
  const [arrival, setArrival] = useState(arrive)
  if (arrival.pathname !== pathname || (arrival.blocked && online)) {
    setArrival(arrive())
  }
  return arrival.blocked
}
