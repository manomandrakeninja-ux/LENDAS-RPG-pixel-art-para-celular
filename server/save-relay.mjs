import { randomInt } from 'node:crypto';

// Os códigos só vivem nesta sala e expiram em dois minutos.
export function saveRelay(players, send, now = Date.now) {
  const pairs = new Map();
  const to = (id, msg) => {
    const player = players.get(id);
    if (player) send(player.socket, msg);
  };
  function stop(id) {
    const pair = pairs.get(id);
    if (!pair) return;
    for (const who of [pair.receiver, pair.sender]) {
      if (who == null) continue;
      pairs.delete(who);
      to(who,{t:'syncStop'});
    }
  }
  function expire() {
    for (const pair of pairs.values()) if (!pair.active && pair.until <= now()) stop(pair.receiver);
  }
  function message(id, raw) {
    if (!raw.startsWith('{"t":"sync')) return false;
    let m;
    try { m = JSON.parse(raw); } catch { return true; }
    expire();
    if (!players.has(id)) return true;
    const pair = pairs.get(id);
    if (m.t === 'syncStop') stop(id);
    else if (!pair && m.t === 'syncOffer') {
      let code;
      do { code = String(randomInt(100000,1000000)); }
      while ([...pairs.values()].some(p=>p.code===code));
      pairs.set(id,{code,receiver:id,until:now()+120000});
      to(id,{t:'syncCode',code});
    } else if (!pair && m.t === 'syncJoin') {
      const p = [...pairs.values()].find(p=>p.code===m.code && p.sender==null);
      if (!p) to(id,{t:'syncInvalid'});
      else {
        p.sender=id;
        pairs.set(id,p);
        to(p.receiver,{t:'syncRequest',name:players.get(id).name});
        to(id,{t:'syncPending'});
      }
    } else if (pair && m.t === 'syncAccept' && id===pair.receiver && pair.sender!=null && !pair.active) {
      pair.active=true;
      pair.next=0;
      to(id,{t:'syncReady',role:'receiver'});
      to(pair.sender,{t:'syncReady',role:'sender'});
    } else if (pair?.active && m.t==='syncChunk' && id===pair.sender) {
      if (!Number.isInteger(m.n) || m.n<1 || m.n>1024 || m.i!==pair.next ||
          (m.i>0 && m.n!==pair.total) || typeof m.data!=='string' || !m.data.length || m.data.length>1400) {
        stop(id);
      } else {
        pair.total=m.n;
        pair.next=(m.i+1)%m.n;
        to(pair.receiver,{t:'syncChunk',i:m.i,n:m.n,data:m.data});
      }
    } else if (pair?.active && m.t==='syncStored' && id===pair.receiver) to(pair.sender,{t:'syncStored'});
    return true;
  }
  return {message,stop,expire};
}
