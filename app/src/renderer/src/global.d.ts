import type { ApiKymera } from '../../compartilhado/api'

declare global {
  interface Window {
    kymera: ApiKymera
  }
}
