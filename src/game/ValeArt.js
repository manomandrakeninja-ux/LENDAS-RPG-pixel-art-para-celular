import { furnitureArt } from './RoomArt.js';
// Miniaturas inéditas na grade de pixels. Personagens, aves e mascotes usam os atlas do jogo.
import { ensureNpcAnims, npcSheetKey, npcIdleFrame, npcOriginY } from './npcArt.js';

const inks = { k:'#251f30', b:'#694038', t:'#a55535', o:'#da8946', g:'#ffc05d', w:'#fff1c9',
  l:'#c4eb75', m:'#50985c', f:'#26625a', c:'#80edff', a:'#348acc', i:'#365387', r:'#b33947', p:'#be94ec' };
const plates = {
  beetle:['   k   k   ','  kkkkkkk  ','  kiic iik ',' kkaccaaakk',' kkaikciakk','k kacikak k',' kkackaikk ','k kkiaikk k','   kkkkk   '],
  flask:['  kkkk  ','  kggk  ','  kwwk  ',' kkcckk ','kwccaack','kcaaaack','kaaiiack',' kiiiik ','  kkkk  '],
  doe:[
    '             kk   kk','             kbk ktkk','              kokotk','              kgggkk','             ktogkotkk','             kogggggwk','            ktogwwkkk',' k         ktoowwk',' kwkkkkkkkktoowwk',
    ' kwgogooogooowwk',' ktoooooooooowk',' kttttottttwwk',' kbttkwwwwktbk','  ktkkkkkkktk','  ktkkb  kbkk','  bk  b   b t','  tk  k   k tk','  kk  kk  k kk'],
  hare:[
    '   kk kk','   kwkkwk','   kwkbwk','   kbkbwk','   kwwwkk','  kwwwwkwk',' kwwwwwwok','kwkwtwwkk','kwktbbwk',' kkwwwkkk','  kkkkkkk'],
  embers:['   kkkkkkkk',' kkiibbbbbiikk','kbbkkttkkbbibk','kbikbrttbbkibk','kiibbbbbbbbiik',' kkibbbbbbiikk','   kkkkkkkk'],
  river:['aaaciaaiaaca','aiiaaaaiiaaa','aacccaaaaaai','aaaaaiiicaaa','iccaacccaaai','aaiaiiaaaaia','ciaaaccaiiii','aaaiiaaaaaci','aaaccaaaaaia','iiiaaaccaaia','aaaiiaaaiaaa','aacaaacaaaci'],
  print:['  rr rr','r rr rr r','rr     rr','   rrr','  rrrrr',' rrrrrrr',' rr   rr'],
  sigil:[
    '       w','      wgw','     wgogw','    wgrkrgw','   wgrgcgrgw','  wgrgcwcgrgw','   wgrgcgrgw','    wgrkrgw','     wgogw','      wgw','       w',
    '   kkkkkkk','  ktttttttk','  kgobbbogk','  kbgggggbk',' kttbbbbtttk','kkkkkkkkkkkkk'],
  bars:['k   k   k   k','tk  tk  tk  tk','otk otk otk otk','otk otk otk otk','kgggggggggggggk','kbbtbbbtbbbtbbk','otk otk otk otk','otk otk otk otk','otk otk otk otk','kgggggggggggggk','ktttbbbtbbbtbbk','tbk tbk tbk tbk','kbk kbk kbk kbk'],
  pennant:['    g','   gwg','    o','  kkkkkkkkkk','  kogggggggk','  kobrrrrrbk','  kobrrwrrbk','  kobrwgwrbk','  kobrrwrrbk','  kobrrrrrbk','  ko krrrk','  ko  krk','  ko   k','  ko','  ko','  ko',' kggk','kttttk'],
  blade:['       w','      wc','     wca','    wca','   wca','k wca','ggca  g',' og  g',' bggg','ob  g','g'],
  briar:['  m  l      m','  fmll    lmm','  fml  l mlm','k  bfmlmfmb  l','kb  bfmlfb  mm',' bk bfmfbb mf','  bktbttkmbb','m ktbkktbfb m','fmktbkktbb mm',' fktfbbtkbmm','  kbbbktbkf','kkbbkbktbbkk'],
  shard:['    w','   wcw','  wcacw',' wccaciw','wcaaiaaiw',' caiaiai','  caiai','   cai','    i'],
  veil:['   pppp','  piggip',' piccccip','picippicip','piippppiip','pipippipip','pipippipip','piippppiip','picippicip',' piccccip','  piggip','   pppp'],
  falls:['  kkkkkkkkkkkkk',' ktttbbtttbttttk','ktgggbgttgggbbgk','kbfwwwcwwccwwcfbk',' kfwcccacccwccfbk',' kfcaccaaacwacfkk','kbfccacawccaccfbk','kbfacwcacccwacfbk',' kmccwcacacwccmk',' kfacwcaaacccaftk','kbfcaccccacccafbk','kbfaccwcaaccccfbk',' kfaccccaacwccfk',' kmcccacwccwacmk',' kfwccawccacccfk','  fwcwcaccwaccf','  cwccaccaccawc',' cwcawcaacacccwc',' wccaccaccwcccwc','wcwcwccwcwcccwcwc',' cwcwwcwwwcwcwwc','  accccaccccaca'],
  ice:[' cccccccccccc','cwwccwwccwccac','acccccccccccca','aiiccaaccaciia',' iiiiiiiiiiii'],
  plank:[' gggggggggggg','goootooootooog','tbbbtbbbbtbbbt','bkkbbkkbbkkbbb'],
  warning:['      g','     grg','    grwrg','   grrwrrg','  grrrwrrrg',' grrrrrrrrrg','grrrrrwrrrrrg','ggggggggggggg'],
  crown:['g   w   g','go gwg og','googwgoog','gooogooog',' ggggggg',' grgcrgg',' kkkkkkk']
};

export function makeValeSprite(scene, id, x, y, size) {
  let obj;
  if(id==='oven' || id==='botica'){
    if(!scene.textures.exists(id))scene.textures.addCanvas(id,furnitureArt(id==='oven'?'meal':'brew')).setFilter(1);
    obj=scene.add.image(x,y,id).setOrigin(.5,.9);
  }else if(id==='warDesk') obj=scene.add.image(x,y,'site-warDesk').setOrigin(.5,.9);
  else if (id==='cart' && scene.textures.exists('site-cart')) {
    obj=scene.add.image(x,y,'site-cart').setOrigin(.5,.86);
  } else if (plates[id]) {
    const key = 'vale-'+id;
    if (!scene.textures.exists(key)) {
      const grid = plates[id];
      const tex = scene.textures.createCanvas(key, Math.max(...grid.map(line=>line.length)), grid.length);
      const ctx = tex.getContext();
      grid.forEach((row,j)=>[...row].forEach((ink,i)=>{
        if (inks[ink]) { ctx.fillStyle = inks[ink]; ctx.fillRect(i,j,1,1); }
      }));
      tex.refresh();
      tex.setFilter(1);
    }
    obj = scene.add.image(x,y,key).setOrigin(0.5,1);
  } else if (ensureNpcAnims(scene,id)) {
    const key = npcSheetKey(id);
    obj = scene.add.sprite(x,y,key,npcIdleFrame(id)).setOrigin(0.5,npcOriginY(id));
    if (scene.anims.exists(key+'-move')) obj.play(key+'-move');
    else if (scene.anims.exists(key+'-idle')) obj.play(key+'-idle');
  } else {
    obj = scene.add.image(x,y,'biome','boss-chest').setOrigin(0.5,0.88);
  }
  obj.setScale(size / obj.height).setDepth(y+2);
  scene.hudCamera?.ignore(obj);
  return obj;
}
