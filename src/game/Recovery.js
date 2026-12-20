import {SAVE_KEY_V2, SAVE_KEY_V1, SAVE_KEY_PRE_RAID, SAVE_KEY_BEFORE_CENTER, SAVE_KEY_CORRUPT,
  SYNC_PREVIOUS, SYNC_COPY, newerSave, migrateSave} from './save.js';

export function recoveryOptions(store) {
  const options=[];
  for(const [key,label] of [[SAVE_KEY_PRE_RAID,'Antes da invasão'],[SYNC_PREVIOUS,'Partida anterior'],
      [SYNC_COPY,'Cópia sincronizada'],[SAVE_KEY_BEFORE_CENTER,'Antes da migração'],[SAVE_KEY_V1,'Arquivo antigo']]) {
    try {
      const raw=store.getItem(key);
      if (!raw) continue;
      const obj=JSON.parse(raw);
      if (!obj?.progression || typeof obj.progression!=='object' || newerSave(obj)) continue;
      const save=migrateSave(obj);
      options.push({save,label:label+' · Nv. '+(save.progression.level||1)});
    } catch { /* Uma cópia ruim não impede a leitura das outras. */ }
  }
  return options;
}

export function recoverAdventure(scene, result = {}) {
  scene.skipSave=true;
  const panel=document.createElement('dialog');
  panel.className='safe-save';
  panel.innerHTML='<h2>Vamos recuperar sua partida</h2><p>O navegador não conseguiu ler o progresso. A gravação automática está suspensa.</p><div></div><p role="status"></p>';
  document.body.append(panel);
  scene.recoveryPanel=panel;
  scene.events.once('shutdown',()=>panel.remove());
  const status=panel.querySelector('[role=status]');
  panel.oncancel=e=>e.preventDefault();
  const action=(label,fn)=>{
    const b=document.createElement('button');
    b.textContent=label;
    b.onclick=()=>{try {fn(b);} catch {status.textContent='Sem acesso ao armazenamento. Libere espaço antes de continuar.';}};
    panel.querySelector('div').appendChild(b);
  };
  const current=()=>result.raw ?? localStorage.getItem(SAVE_KEY_V2)??localStorage.getItem(SAVE_KEY_V1);
  const download=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([current()??''],{type:'text/plain'}));
    a.download='lendas-recuperacao.txt'; a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
  };
  if (result.incompatible) {
    const url = new URL(location.href);
    const other = url.searchParams.get('partida')==='2' ? 1 : 2;
    panel.querySelector('h2').textContent='Esta partida precisa de uma versão mais recente';
    panel.querySelector('p').textContent='Seu progresso está protegido. Atualize o jogo ou abra a outra partida para jogar sem substituir esta.';
    action('Recarregar o jogo',()=>location.reload());
    action('Abrir partida '+other,()=>{
      url.searchParams.set('partida',other);
      location.assign(url.href);
    });
    action('Baixar cópia da partida',download);
    panel.showModal();
    return;
  }
  const commit=save=>{
    const raw=current();
    if(raw) localStorage.setItem(SAVE_KEY_CORRUPT,raw);
    if(save) {
      localStorage.setItem(SAVE_KEY_V2,JSON.stringify(save));
      location.reload();
    } else {
      scene.skipSave=false;
      panel.close();
      panel.remove();
    }
  };
  for(const {save,label} of recoveryOptions(localStorage)) action('Restaurar • '+label,()=>commit(save));
  action('Baixar arquivo danificado',download);
  action('Importar backup',()=>panel.querySelector('input').click());
  const input=document.createElement('input');
  input.type='file';input.hidden=true;panel.appendChild(input);
  input.onchange=async()=>{
    if(!input.files[0]) return;
    try {
      const {decodeBackup}=await import('./saveBackup.js');
      commit(await decodeBackup(await input.files[0].text()));
    } catch {status.textContent='Não foi possível restaurar este arquivo.';}
  };
  action('Iniciar nova aventura',b=>{
    if(!b.dataset.confirm){b.dataset.confirm='1';b.textContent='Confirmar nova partida';return;}
    commit(null);
  });
  panel.showModal();
}

export function showSaveStatus(scene,ok) {
  if(ok) {scene.storageWarning?.remove();scene.storageWarning=null;return;}
  if(scene.storageWarning) return;
  const warning=document.createElement('button');
  warning.className='save-warning';
  if (scene.storageBlocked) warning.classList.add('save-warning--temporary');
  warning.textContent=scene.storageBlocked ? 'Sem salvamento local • Exportar' : 'Progresso não salvo • Exportar agora';
  if (scene.storageBlocked) warning.title='O navegador bloqueou o armazenamento. Baixe a partida antes de sair.';
  warning.setAttribute('role','alert');
  warning.onclick=()=>scene.settingsPanel.backupExport(true);
  document.body.append(warning);
  scene.storageWarning=warning;
  scene.events.once('shutdown',()=>{warning.remove();scene.storageWarning=null;});
}
