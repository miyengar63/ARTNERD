// Explicit opt-in. The public Pages build sets this false; no Jira request is made in demo mode.
export const LIVE = import.meta.env.VITE_JIRA_LIVE === 'true';
const key = (pi,scope,slot) => JSON.stringify([pi,scope,slot]);
export function makeLive(onChange, onStamp) {
  let config = null, error = '', generation = 0;
  const data = new Map(), pending = new Map();
  async function request(url) {
    const r = await fetch(url,{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});
    let body;try{body=await r.json()}catch{throw new Error('Jira backend is not available.')}
    if(!r.ok)throw new Error(body.message || 'Jira connection or mapping failed.');
    return body;
  }
  const api = {
    get config(){return config}, get error(){return error},
    state(pi,scope,slot){return config?.pis?.find(p=>p.id===pi)?.states?.[scope]?.[slot-1] || 'unmapped'},
    get(pi,scope,slot){return data.get(key(pi,scope,slot)) || null},
    async configure(refresh=false) {
      const gen=++generation;data.clear();pending.clear();config=null;error='';
      onChange();try{
        const response=await request('/api/jira/live/config'+(refresh?'?refresh=true':''));
        if(gen!==generation)return null;
        if(response.mode!=='jira'||!Array.isArray(response.pis)||!response.pis.some(p=>p.id===response.currentPi))throw new Error('Invalid PI configuration.');
        config=response;onChange();return config;
      }catch(e){if(gen===generation){error=e.message;onChange()}return null}
    },
    // Check for newly started PIs or changed sprint states without clearing metrics.
    async mappingChanged() {
      if(!config)return true;
      try {
        const response=await request('/api/jira/live/config');
        if(response.mode!=='jira'||!Array.isArray(response.pis))return false;
        const signature=c=>JSON.stringify([c.currentPi,c.mappingRevision,c.pis]);
        return signature(response)!==signature(config);
      }catch{return false;} // Preserve the last real data; manual refresh exposes connection errors.
    },
    async load(pi,scope,slot) {
      if(!config)return;
      const k=key(pi,scope,slot), state=api.state(pi,scope,slot);
      if(state==='future'||state==='unmapped')return;
      if(pending.has(k))return pending.get(k);
      if(data.has(k))return;
      const gen=generation;
      data.set(k,{dataStatus:'loading'});onChange();
      const job=(async()=>{
        try{
          const q=new URLSearchParams({pi,scope,slot:String(slot)});
          const row=await request('/api/jira/live/sprint?'+q);
          if(gen!==generation)return;
          if(row.pi!==pi||row.slot!==slot||row.source!=='jira')throw new Error('Unexpected Jira data selection.');
          if(row.dataStatus==='ready'){
            const required=['committed','added','removed','revisedTotal'].concat(row.state==='closed'?['completed','originalCompleted','additionalCompleted']:[]);
            if(required.some(f=>typeof row[f]!=='number'||!Number.isFinite(row[f])||row[f]<0))throw new Error('Jira returned incomplete Story Points.');
            if(Math.abs(row.committed+row.added-row.removed-row.revisedTotal)>0.0001)throw new Error('Jira scope totals do not reconcile.');
            if(row.state==='closed'&&Math.abs(row.originalCompleted+row.additionalCompleted-row.completed)>0.0001)throw new Error('Jira completion totals do not reconcile.');
          }
          data.set(k,row);
          if(row.dataStatus==='ready'&&row.readAt)onStamp(row.readAt);
        }catch(e){if(gen===generation)data.set(k,{dataStatus:'error',message:e.message})}
        finally{if(gen===generation){pending.delete(k);onChange()}}
      })();
      pending.set(k,job);return job;
    }
  };
  return api;
}
