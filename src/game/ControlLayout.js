const buttons = ['#world-action','#gather-action','[data-touch=dodge]','[data-touch=special]'];
const clamp = (x,min,max) => Math.min(max,Math.max(min,x));
export function fitControl(point, w,h, width,height) {
  return {
    left: clamp(point.x * width - w/2, 6, width-w-6),
    top: clamp(point.y * height - h/2, 6, height-h-6)
  };
}
function overlaps(a,b) {
  return a.left < b.right-3 && a.right > b.left+3 && a.bottom > b.top+3 && a.top < b.bottom-3;
}

// A posição normalizada pertence apenas ao aparelho, orientação e lado do joystick.
export class ControlLayout {
  constructor(touch) {
    this.touch = touch;
    this.items = buttons.map(q=>document.querySelector(q));
    this.refresh = () => {
      this.close();
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(()=>this.apply());
    };
    window.addEventListener('resize',this.refresh);
  }
  get key() {
    return 'lendas-layout-' + (innerWidth > innerHeight ? 'horizontal' : 'vertical') +
      (document.body.classList.contains('stick-right') ? '-dir' : '-esq');
  }
  clear() {
    this.items.forEach(b=>b.style.removeProperty('translate'));
  }
  apply() {
    this.clear();
    if (!this.touch.enabled) return;
    let positions;
    try { positions = JSON.parse(localStorage.getItem(this.key)); } catch { return; }
    if (!Array.isArray(positions)) return;
    this.items.forEach((el,i)=>{
      const point=positions[i];
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
      const rect=el.getBoundingClientRect();
      if (!rect.width) return;
      const p=fitControl(point, rect.width,rect.height,innerWidth,innerHeight);
      el.style.translate=`${p.left-rect.left}px ${p.top-rect.top}px`;
    });
    const boxes=this.items.map(b=>b.getBoundingClientRect());
    const base = this.touch.base.getBoundingClientRect();
    if(boxes.some((a,i)=>overlaps(a,base) || boxes.slice(i+1).some(b=>overlaps(a,b)))) this.clear();
  }
  edit() {
    if (this.panel || !this.touch.enabled) return;
    this.touch.resetAllInputs();
    const panel = document.createElement('div');
    panel.className='control-layout';
    panel.setAttribute('role','dialog');
    panel.setAttribute('aria-label','Editar controles');
    panel.innerHTML='<div><p role="status">Arraste os quatro botões</p><button data-layout="reset">Padrão</button><button data-layout="cancel">Cancelar</button><button data-layout="save">Salvar</button></div>';
    this.panel=panel;
    document.body.append(panel);
    const models=this.items.map((el,i)=>{
      const node=document.createElement('button');
      node.textContent=['Atacar','Interagir','Esquiva','Especial'][i];
      const b=el.getBoundingClientRect();
      Object.assign(node.style,{left:b.left+'px',top:b.top+'px',width:b.width+'px',height:b.height+'px',borderRadius:i>1?'50%':'8px'});
      panel.append(node);
      let drag;
      node.onpointerdown=e=>{
        const r=node.getBoundingClientRect();
        drag={x:e.clientX-r.left,y:e.clientY-r.top};
        node.setPointerCapture(e.pointerId);
      };
      node.onpointermove=e=>{
        if (!drag || !node.hasPointerCapture(e.pointerId)) return;
        node.style.left=clamp(e.clientX-drag.x,6,innerWidth-b.width-6)+'px';
        node.style.top=clamp(e.clientY-drag.y,6,innerHeight-b.height-6)+'px';
      };
      node.onlostpointercapture=()=>{drag=null;};
      return node;
    });
    const status=panel.querySelector('p');
    panel.onclick=e=>{
      const action=e.target.dataset.layout;
      if(!action) return;
      try {
        if(action==='save') {
          const rects=models.map(el=>el.getBoundingClientRect());
          const obstacles=[this.touch.base,...document.querySelectorAll('#mobile-drawer-toggle,.quest-tracker,.touch-top button,#lan-button,.settings-toggle,#store-all-action'),
            panel.firstElementChild].filter(Boolean).map(el=>el.getBoundingClientRect());
          if(rects.some((a,i)=>[...rects.slice(i+1),...obstacles].some(b=>overlaps(a,b)))) {
            status.textContent='Separe os controles antes de salvar';
            return;
          }
          localStorage.setItem(this.key,JSON.stringify(rects.map(r=>({x:(r.left+r.width/2)/innerWidth,y:(r.top+r.height/2)/innerHeight}))));
        } else if(action==='reset') localStorage.removeItem(this.key);
      } catch { status.textContent='Não foi possível salvar neste navegador';return; }
      this.close();
      this.apply();
    };
    panel.querySelector('[data-layout=save]').focus();
  }
  close() { this.panel?.remove(); this.panel=null; }
  destroy() {
    window.removeEventListener('resize',this.refresh);
    cancelAnimationFrame(this.frame);
    this.close();
    this.clear();
  }
}
