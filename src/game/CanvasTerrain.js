// Agrupa só as três camadas estáticas alinhadas. Água, lava e estradas
// deslocadas meio tile continuam com o desenho original do Phaser.
const SIDE = 8;
const LIMIT = 24;

export function installCanvasTerrain(world, tile) {
  const layers = [world.groundLayer, world.overlayLayer2, world.overlayLayer];
  const original = layers.map(layer => layer.renderCanvas);
  const size = tile * SIDE;
  const pool = [];
  let frame = 0;
  let activeCamera = null;
  let disabled = false;

  function clear() {
    for (const entry of pool) entry.canvas.width = entry.canvas.height = 0;
    pool.length = 0;
    activeCamera = null;
  }

  function acquire(col, row, mask) {
    let oldest;
    for (const entry of pool) {
      if (entry.col === col && entry.row === row && entry.mask === mask) {
        entry.used = frame;
        return entry;
      }
      if (!oldest || entry.used < oldest.used) oldest = entry;
    }
    if (pool.length < LIMIT) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas de terreno indisponível');
      ctx.imageSmoothingEnabled = false;
      oldest = {canvas,ctx};
      pool.push(oldest);
    }
    const ctx = oldest.ctx;
    ctx.clearRect(0, 0, size, size);
    // Os IDs são globais, mas o atlas compacto só contém a janela atual.
    // A chave inclui a origem da janela para os blocos parciais da borda.
    const left = col - world.winCol0;
    const top = row - world.winRow0;
    for (const layer of layers) {
      if (!layer.visible) continue;
      const data = layer.layer.data;
      for (let y = 0; y < SIDE; y++) {
        const line = data[top + y];
        if (!line) continue;
        for (let x = 0; x < SIDE; x++) {
          const id = line[left + x]?.index;
          if (!(id > 0)) continue;
          const set = layer.gidMap[id];
          const uv = set?.getTileTextureCoordinates(id);
          if (!uv) continue;
          ctx.drawImage(set.image.getSourceImage(), uv.x, uv.y, tile, tile, x * tile, y * tile, tile, tile);
        }
      }
    }
    return Object.assign(oldest, {col,row,mask,used:frame});
  }

  layers[0].renderCanvas = function(renderer, src, camera, parent) {
    activeCamera = null;
    const view = camera.worldView;
    const x0 = Math.floor(view.left / size), y0 = Math.floor(view.top / size);
    const x1 = Math.floor(view.right / size), y1 = Math.floor(view.bottom / size);
    const count = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (disabled || parent || camera.rotation || camera.alpha !== 1 || count > LIMIT ||
        layers.some(l => l.alpha !== 1 || l.scaleX !== 1 || l.scaleY !== 1)) {
      return original[0].call(this, renderer, src, camera, parent);
    }
    frame++;
    const {winCol0,winRow0} = world;
    const mask = (layers[1].visible ? 1 : 0) | (layers[2].visible ? 2 : 0);
    const list = [];
    try {
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const col = x * SIDE, row = y * SIDE;
          const inside = col >= winCol0 && row >= winRow0 &&
            col + SIDE <= winCol0 + src.layer.width && row + SIDE <= winRow0 + src.layer.height;
          list.push(acquire(col, row, inside ? mask : [mask,winCol0,winRow0].join('/')));
        }
      }
    } catch {
      clear();
      disabled = true;
      return original[0].call(this, renderer, src, camera, parent);
    }
    const ctx = renderer.currentContext;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(-camera.scrollX, -camera.scrollY);
    // O Canvas mistura a borda de dois blocos adjacentes em escalas fracionárias.
    // Projeta cada borda uma só vez na grade de pixels para não abrir frestas.
    const matrix = ctx.getTransform();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (const block of list) {
      const x = block.col * tile * matrix.a + matrix.e;
      const y = block.row * tile * matrix.d + matrix.f;
      const left = Math.round(x), top = Math.round(y);
      ctx.drawImage(block.canvas, left, top, Math.round(x + size * matrix.a) - left,
        Math.round(y + size * matrix.d) - top);
    }
    ctx.restore();
    activeCamera = camera;
  };
  for (let i = 1; i < layers.length; i++) {
    layers[i].renderCanvas = function(renderer,src,camera,parent) {
      if (activeCamera !== camera) return original[i].call(this, renderer, src, camera, parent);
    };
  }
  world.scene.events.once('shutdown', clear);
  return clear;
}
