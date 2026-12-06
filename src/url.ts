/**
 * URL of a file in public/ (e.g. asset('assets/glb/x.glb')). The site may be served from a sub-path
 * (GitHub Pages: /midnight-rotunda/), which Vite exposes as BASE_URL; '/' in development.
 */
export const asset = (path: string) => import.meta.env.BASE_URL + path.replace(/^\//, '')
