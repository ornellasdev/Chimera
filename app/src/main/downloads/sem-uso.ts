/** Fica no lugar das partes do WebTorrent que o Kymera não usa. Veja `electron.vite.config.ts`. */
export default class SemUso {
  static readonly WEBRTC_SUPPORT = false
}
