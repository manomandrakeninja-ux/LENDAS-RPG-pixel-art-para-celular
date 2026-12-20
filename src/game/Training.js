export function trainingList(scene) {
  const mobile = scene.touch?.enabled;
  const progress=scene.training;
  return [
    [scene.campaign.state.completedCount > 0, 'Acenda a fogueira', 'Colete nos dois tocos a sudeste da praça. Siga a seta dourada.'],
    [progress.map, 'Conheça as rotas', mobile ? 'Toque no minimapa e escolha uma região.' : 'Pressione M e escolha uma região.'],
    [progress.attack, 'Pratique o ataque', 'Segure Atacar para encadear três golpes. O terceiro é mais forte.'],
    [progress.dodge, 'Saia da linha de ataque', mobile ? 'Mova o joystick e toque em Esquiva.' : 'Mova-se e pressione Espaço.'],
    [scene.realm.path, 'Escolha uma classe', 'Na aba Reino, escolha Guarda, Duelista ou Batedor. Você pode trocar depois.'],
    [progress.hunt, 'Defenda o Vale', 'Derrote um monstro fora da praça. Uma esquiva perfeita dá 1,4 s para contra-atacar.']
  ];
}

export function claimTraining(scene) {
  if (scene.training.claimed || !trainingList(scene).every(([done])=>done)) return false;
  scene.training.claimed=true;
  scene.economy.addCoins(25);
  scene.save();
  return true;
}

export function trainingPanel(scene) {
  const list=trainingList(scene);
  const n=list.filter(([done])=>done).length;
  return `<section class="training">
    <header><h3>Primeiros passos · ${n}/${list.length}</h3>
    <button data-training="claim" ${scene.training.claimed||n<list.length?'disabled':''}>
      ${scene.training.claimed?'Recompensa recebida':'Receber 25 moedas'}</button></header>
    <ol>${list.map(([done,title,hint],i)=>`<li class="${done?'done':''}"><b>${done?'✓':i+1}</b><div><strong>${title}</strong><p>${hint}</p></div></li>`).join('')}</ol>
  </section>`;
}
