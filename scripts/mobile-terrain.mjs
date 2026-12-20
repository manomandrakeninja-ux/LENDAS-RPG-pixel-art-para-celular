import { PNG } from 'pngjs';

// Derivado NEAREST do atlas aprovado. Cada quadro mantém a posição original no índice.
export function mobileTerrain(png) {
  const source = PNG.sync.read(png);
  if (source.width % 48 || source.height % 48) throw new Error('O atlas deve usar blocos de 48 px.');
  const target = new PNG({width:source.width/2,height:source.height/2});
  for (let y=0;y<target.height;y++) {
    for (let x=0;x<target.width;x++) {
      const src = 4*(2*y*source.width+2*x);
      target.data.writeUInt32LE(source.data.readUInt32LE(src), 4*(y*target.width+x));
    }
  }
  return PNG.sync.write(target);
}
