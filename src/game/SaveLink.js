import { SAVE_KEY_V2, SYNC_COPY, SYNC_PREVIOUS } from './save.js';
import { decodeBackup, exportSaveCode } from './saveBackup.js';

export class SaveLink {
  constructor(lan, root) {
    this.lan = lan;
    this.root = root;
    this.epoch = 0;
    root.innerHTML = `<summary>Sincronizar partida</summary>
    <p>Use apenas em rede de confiança. A cópia recebida fica separada até você escolher jogar com ela.</p>
    <p role="status"></p>
    <div data-idle>
      <button data-sync="offer">Receber neste aparelho</button>
      <label>Código do outro aparelho <input maxlength="6" inputmode="numeric" autocomplete="off"></label>
      <button data-sync="join">Enviar minha partida</button>
    </div>
    <button data-sync="accept">Autorizar recebimento</button>
    <button data-sync="stop">Cancelar vínculo</button>
    <button data-sync="use">Jogar com a cópia recebida</button>
    <button data-sync="undo">Voltar à partida anterior</button>`;
    this.status = root.querySelector('[role=status]');
    this.input = root.querySelector('input');
    root.addEventListener('click', e => this.action(e.target.dataset.sync));
    this.reset();
  }
  send(t, fields={}) {
    if (this.lan.connected && this.lan.ws?.readyState===1) this.lan.ws.send(JSON.stringify({t,...fields}));
  }
  reset(text='') {
    clearTimeout(this.timer);
    this.epoch++;
    this.timer=null;
    this.busy=false;
    this.pending=false;
    this.chunks=[];
    this.role='';
    this.input.value='';
    this.status.textContent=text;
    this.render();
  }
  render() {
    const show = (selector, visible) => { this.root.querySelector(selector).hidden=!visible; };
    show('[data-idle]', this.lan.connected && !this.role);
    show('[data-sync=accept]',this.role==='request');
    show('[data-sync=stop]',this.role);
    if (!this.lan.connected && !this.status.textContent) this.status.textContent='Conecte os dois aparelhos ao mesmo servidor LAN.';
    try {
      const copy = JSON.parse(localStorage.getItem(SYNC_COPY));
      show('[data-sync=use]',copy && !this.role);
      if (copy) this.root.querySelector('[data-sync=use]').textContent='Usar cópia • Nv. '+Number(copy.progression?.level||1)+' • '+new Date(copy.savedAt).toLocaleString('pt-BR');
      show('[data-sync=undo]',!!localStorage.getItem(SYNC_PREVIOUS) && !this.role);
    } catch { this.status.textContent='Armazenamento indisponível.'; }
  }
  action(key) {
    if (!key || (!this.lan.connected && !['use','undo'].includes(key))) return;
    if (key==='offer') this.send('syncOffer');
    if (key==='join') {
      const code=this.input.value.trim();
      if (/^[0-9]{6}$/.test(code)) this.send('syncJoin',{code});
      else this.status.textContent='Informe os seis números.';
    }
    if (key==='accept') this.send('syncAccept');
    if (key==='stop') { this.send('syncStop'); this.reset(); }
    if (key==='use' || key==='undo') this.switchSave(key==='use'?SYNC_COPY:SYNC_PREVIOUS);
  }
  switchSave(key) {
    if (this.role || !window.confirm('Carregar esta partida e reiniciar? Seu progresso atual ficará guardado como partida anterior.')) return;
    try {
      const raw=localStorage.getItem(key);
      if (!JSON.parse(raw)?.progression || !this.lan.scene.save()) throw Error();
      const current=localStorage.getItem(SAVE_KEY_V2);
      localStorage.setItem(SYNC_PREVIOUS,current);
      localStorage.setItem(SAVE_KEY_V2,raw);
      this.lan.scene.skipSave=true;
      window.location.reload();
    } catch { this.status.textContent='Não foi possível trocar de partida. Confira o espaço disponível.'; }
  }
  schedule() {
    if (this.role!=='sender') return;
    if (this.busy) { this.pending=true; return; }
    if (!this.timer) this.timer=setTimeout(()=>this.push(this.epoch),650);
  }
  async push(epoch) {
    this.timer=null;
    this.busy=true;
    try {
      const code=await exportSaveCode();
      const n=Math.ceil(code.length/1400);
      if (n>1024) throw Error();
      for (let i=0;i<n;i++) {
        if (epoch!==this.epoch) return;
        this.send('syncChunk',{i,n,data:code.slice(i*1400,(i+1)*1400)});
        await new Promise(resolve=>setTimeout(resolve,35));
      }
    } catch { if (epoch===this.epoch) this.status.textContent='Falha ao preparar a cópia.'; }
    if (epoch===this.epoch) {
      this.busy=false;
      if (this.pending) { this.pending=false; this.schedule(); }
    }
  }
  async message(m) {
    if (m.t==='syncStop') return this.reset('Vínculo encerrado. As cópias salvas foram mantidas.');
    if (m.t==='syncInvalid') return this.reset('Código inválido ou expirado.');
    if (m.t==='syncCode') {
      this.role='waiting';
      this.status.textContent='Digite no outro aparelho em até 2 minutos • '+m.code;
    }
    if (m.t==='syncPending') { this.role='waiting'; this.status.textContent='Aguardando autorização.'; }
    if (m.t==='syncRequest') {
      this.role='request';
      this.status.textContent='Receber as partidas salvas por '+m.name+' durante esta conexão? A cópia recebida anteriormente será substituída.';
    }
    if (m.t==='syncReady') {
      this.role=m.role;
      this.status.textContent=this.role==='sender' ? 'Enviando a cada salvamento.' : 'Aguardando partida.';
      if (this.role==='sender' && !this.lan.scene.save()) this.status.textContent='Falha ao salvar a partida.';
    }
    if (m.t==='syncStored') this.status.textContent='Cópia confirmada no outro aparelho. Sincronização ativa.';
    if (m.t==='syncChunk' && this.role==='receiver') {
      if (m.i!==this.chunks.length || !Number.isInteger(m.n) || m.n>1024 || m.n<=m.i ||
          typeof m.data!=='string' || m.data.length>1400) return;
      this.chunks.push(m.data);
      if (this.chunks.length<m.n) return;
      const code=this.chunks.join('');
      this.chunks=[];
      const epoch=this.epoch;
      const seq=this.sequence=(this.sequence||0)+1;
      try {
        const save=await decodeBackup(code);
        if (epoch!==this.epoch || seq!==this.sequence) return;
        if (!save.camp || !save.inventory || !save.player) throw Error();
        localStorage.setItem(SYNC_COPY,JSON.stringify(save));
        this.send('syncStored');
        this.status.textContent='Cópia recebida. Cancele o vínculo para carregá-la.';
      } catch { if (epoch===this.epoch) this.status.textContent='Falha na validação ou armazenamento da cópia.'; }
    }
    this.render();
  }
}
