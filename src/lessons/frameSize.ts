export function previewDimensions(frame: Pick<VideoFrame, 'displayWidth' | 'displayHeight'>) {
  const scale = Math.min(1, 1280 / frame.displayWidth, 960 / frame.displayHeight)
  return {
    width: Math.max(1, Math.round(frame.displayWidth * scale)),
    height: Math.max(1, Math.round(frame.displayHeight * scale)),
  }
}
