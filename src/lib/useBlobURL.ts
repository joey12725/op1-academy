import { useEffect, useState } from 'react'

export function useBlobURL(blob?: Blob) {
  const [source, setSource] = useState<{ blob: Blob; url: string }>()
  useEffect(() => {
    if (!blob) {
      setSource(undefined)
      return
    }
    const url = URL.createObjectURL(blob)
    setSource({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return source && source.blob === blob ? source.url : undefined
}
