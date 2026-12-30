type Box = { width: number; height: number }

export function fitInside(size: Box, frame: Box): Box {
  const scale = Math.min(frame.width / size.width, frame.height / size.height)
  return { width: Math.round(size.width * scale * 10) / 10, height: Math.round(size.height * scale * 10) / 10 }
}
