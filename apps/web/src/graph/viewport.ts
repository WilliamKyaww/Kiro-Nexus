export interface Camera { x: number; y: number; zoom: number }
export const fit: Camera = { x: 0.5, y: 0.5, zoom: 1 };
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export function pan(camera: Camera, dx: number, dy: number): Camera {
  return { ...camera, x: clamp(camera.x + dx, 0, 1), y: clamp(camera.y + dy, 0, 1) };
}
export function zoomAt(camera: Camera, factor: number, x = camera.x, y = camera.y): Camera {
  const zoom = clamp(camera.zoom * factor, 0.5, 8);
  const shift = 1 - camera.zoom / zoom;
  return pan({ ...camera, zoom }, (x - camera.x) * shift, (y - camera.y) * shift);
}
