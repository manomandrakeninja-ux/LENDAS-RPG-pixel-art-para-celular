// Interseção aproximada do tronco/copa com a linha de visão, em qualquer rotação.
export function treeInSight(dx, dz, cameraX, cameraZ, cameraHeight) {
  const length = Math.hypot(cameraX, cameraZ);
  if (length < 1) return false;
  const along = (cameraX * dx + cameraZ * dz) / length;
  return along > 0 && along < length && along * cameraHeight < length * 108 &&
    Math.abs(cameraX * dz - cameraZ * dx) < 41 * length;
}

// Em modo automático, janelas mais longas para subir evitam oscilações ao girar a câmera.
export function sampleFrameTime(state, ms) {
  if (!Number.isFinite(ms) || ms <= 0 || ms > 180) return false;
  state.elapsed += ms;
  state.frames++;
  if (state.elapsed < 3000) return false;
  const fps = 1000 * state.frames / state.elapsed;
  state.frames = state.elapsed = 0;
  state.fast = fps > 53 ? state.fast + 1 : 0;
  const change = fps < 29 ? -1 : state.fast >= 3 ? 1 : 0;
  if (change) state.fast = 0;
  const next = Math.max(0, Math.min(2, state.step + change));
  if (next === state.step) return false;
  state.step = next;
  return true;
}

// Mantém o tamanho do herói estável em telas baixas. Distância em unidades do mundo.
export function cameraDistance(height, zoom, level) {
  const wide = Math.min(920, Math.max(320, 1040 / zoom));
  const phone = { near: 350, normal: 445, far: 560, farthest: 700 }[level] ?? 445;
  const blend = Math.min(1, Math.max(0, (height - 500) / 220));
  return phone + (wide - phone) * blend;
}

// O canto superior é o ponto mais distante do chão. Um círculo em torno do alvo
// cobre todos os ângulos de rotação, inclusive durante a interpolação da câmera.
export function groundSpan(distance, aspect, pitch, fovDeg, recenter, tile) {
  const y = distance * Math.sin(pitch);
  const z = distance * Math.cos(pitch);
  const tilt = Math.atan2(y - 16, z);
  const slope = Math.tan(fovDeg * Math.PI / 360);
  const t = y / (Math.sin(tilt) - slope * Math.cos(tilt));
  const depth = t * (Math.cos(tilt) + slope * Math.sin(tilt)) - z;
  const radius = Math.hypot(depth, t * slope * aspect);
  return 2 * tile * Math.ceil((radius + recenter + tile) / tile);
}
