// A grade lógica e as colisões continuam em 48 px. Só as imagens dos GIDs
// presentes na janela do Phaser são ampliadas. O 3D lê diretamente a versão compacta.
export function paintTerrainWindow(cache, grids, col, row, size, tile) {
  const {atlas, source, tileset, sourceTile} = cache;
  const ids = cache.ids;
  ids.clear();
  for (const layer of [grids.ground, grids.overlay, grids.overlay2]) {
    for (let y=row; y<row+size; y++) {
      const offset=y*grids.cols+col;
      for (let i=offset; i<offset+size; i++) {
        const id=layer[i]-tileset.firstgid;
        if (id>=0) ids.add(id);
      }
    }
  }
  const columns = atlas.width / tile;
  const height = Math.ceil(ids.size/columns)*tile;
  if (height > atlas.height) atlas.setSize(atlas.width,height);
  const ctx = atlas.context;
  ctx.imageSmoothingEnabled=false;
  ctx.clearRect(0,0,atlas.width,atlas.height);
  let slot=0;
  for (const id of ids) {
    const coords=tileset.texCoordinates[id];
    coords.x = (slot%columns)*tile;
    coords.y = Math.floor(slot/columns)*tile;
    ctx.drawImage(source, (id%tileset.columns)*sourceTile, Math.floor(id/tileset.columns)*sourceTile,
      sourceTile,sourceTile,coords.x,coords.y,tile,tile);
    slot++;
  }
  atlas.refresh();
}
