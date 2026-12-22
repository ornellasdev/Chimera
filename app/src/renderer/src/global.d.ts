import type { ApiChimera } from '../../compartilhado/api'

declare global {
  interface Window {
    chimera: ApiChimera
  }
}
