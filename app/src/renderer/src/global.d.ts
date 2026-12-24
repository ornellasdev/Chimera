import type { ApiKymera } from '../../compartilhado/api'
import type { PonteDoOverlay } from '../../compartilhado/overlay'

declare global {
  interface Window {
    kymera: ApiKymera
    /** Só na página do overlay, que não tem `kymera`. */
    overlay: PonteDoOverlay
  }
}
