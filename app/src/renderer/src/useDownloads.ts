import { useEffect, useState } from 'react'
import type { DownloadNaTela } from '../../compartilhado/api'

/** Torrents da pessoa, sempre atualizados. */
export function useDownloads(): DownloadNaTela[] {
  const [downloads, setDownloads] = useState<DownloadNaTela[]>([])

  useEffect(() => {
    const cancelar = window.kymera.aoMudarDownloads(setDownloads)
    void window.kymera.downloads.ver().then(setDownloads)
    return cancelar
  }, [])

  return downloads
}
