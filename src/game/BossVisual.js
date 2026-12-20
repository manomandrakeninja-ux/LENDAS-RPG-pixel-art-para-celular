// The campaign borrows the combat behaviour of a base species. Keep that
// separate from the appearance, and from the random walk animation angle.
export function bossKind(actor) {
  return actor.kind==='boss'?'titan':actor.visualKind || actor.kind || 'slime';
}

export function isFurious(actor) {
  if(!actor || actor.dead || !(actor.health>0))return false;
  if(actor.enraged)return true;
  if(actor.definition?.rage || actor.hasPhase2===false)return false;
  return actor.health<=actor.maxHealth*.5;
}

const colors={
  wolfBoss:0xffcf70, treant:0xa5ee7a, bear:0xdceaff, waterSpirit:0x51efcf,
  banditBoss:0xffac50, griffin:0xffdf93, emberKnightBoss:0xff7940,
  abyssLord:0xd486ff, dragon:0xff6c41, hydra:0x9ef246, ghostCaptain:0x92fff8,
  pharaoh:0xffd24e, frostGiant:0x7cddff, titan:0xff792d
};

export function updateCrest(scene,actor) {
  if(scene.crestOwner!==actor) {
    scene.crestOwner?.battleCrest?.setVisible(false);
    scene.crestOwner=actor;
  }
  if(!actor || !actor.active || !actor.addAt)return;
  if(scene.is3DActive?.()) {
    actor.battleCrest?.setVisible(false);
    return;
  }
  const fury=isFurious(actor);
  if(!actor.battleCrest) {
    const marks=scene.add.graphics();
    actor.addAt(marks,0);
    actor.battleCrest=marks;
    scene.hudCamera?.ignore(marks);
  }
  const marks=actor.battleCrest;
  marks.setVisible(true);
  if(marks.lastFury===fury)return;
  marks.lastFury=fury;
  const color=fury?0xff6842:colors[bossKind(actor)]??0xffc567;
  const count=fury?8:4;
  marks.clear().lineStyle(2,color,.72);
  // Elliptical, broken seal under the feet. Leave the centre free for warnings.
  for(let n=0;n<count;n++) {
    const angle=n*2*Math.PI/count;
    const xy=(a,r)=>[Math.round(r*Math.cos(a)),Math.round(.43*r*Math.sin(a))];
    const at=xy(angle,35);
    marks.fillStyle(color,.85).fillTriangle(...at,...xy(angle-.088,29),...xy(angle+.088,29));
    marks.beginPath();
    marks.moveTo(...xy(angle+.11,29));
    for(let i=1;i<=6;i++)marks.lineTo(...xy(angle+.11+(2*Math.PI/count-.22)*i/6,29));
    marks.strokePath();
  }
}
