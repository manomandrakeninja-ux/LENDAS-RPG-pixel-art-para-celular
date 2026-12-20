/** Phaser Canvas envia inclusive imagens das cavernas fora da tela ao desenhista.
 * Filtra apenas objetos com limites conhecidos. A HUD e a simulação ficam intactas. */
export function filterWorld(children, camera) {
  const view = camera.worldView;
  const cx = view.centerX, cy = view.centerY;
  const cos = Math.abs(Math.cos(camera.rotation)), sin = Math.abs(Math.sin(camera.rotation));
  const halfW = (view.width * cos + view.height * sin) / 2 + 24;
  const halfH = (view.height * cos + view.width * sin) / 2 + 24;
  const visible = [];
  for (const obj of children) {
    if ((obj.cameraFilter & camera.id) || !obj.willRender(camera)) continue;
    if (obj.scrollFactorX === 1 && obj.scrollFactorY === 1 &&
        (obj.type === 'Image' || obj.type === 'Sprite' || obj.type === 'Ellipse' || obj.type === 'Text') &&
        obj.originX >= 0 && obj.originX <= 1 && obj.originY >= 0 && obj.originY <= 1) {
      const margin = Math.abs(obj.width * obj.scaleX) + Math.abs(obj.height * obj.scaleY);
      if (Math.abs(obj.x - cx) > halfW + margin || Math.abs(obj.y - cy) > halfH + margin) continue;
    }
    visible.push(obj);
  }
  return visible;
}

export function installWorldFilter(scene) {
  const cameras = scene.cameras;
  const original = cameras.getVisibleChildren;
  cameras.getVisibleChildren = function(children, camera) {
    if (camera === scene.hudCamera) {
      const hud = [];
      for (const obj of children) {
        if (!(obj.cameraFilter & camera.id) && obj.willRender(camera)) hud.push(obj);
      }
      return hud;
    }
    if (camera !== this.main || camera.disableCull) return original.call(this, children, camera);
    return filterWorld(children, camera);
  };
  scene.events.once('shutdown', () => { cameras.getVisibleChildren = original; });
}
