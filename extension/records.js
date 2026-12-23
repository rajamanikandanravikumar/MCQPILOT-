// One local record per inference. Never store page URLs, credentials or student IDs.
const Records = (() => {
  let connection;
  function open() {
    return connection ??= new Promise((resolve,reject)=>{
      const req=indexedDB.open("mcqpilot-history",1);
      req.onupgradeneeded=()=>req.result.createObjectStore("entries",{keyPath:"id"});
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function transaction(fn,mode="readwrite"){
    const db=await open();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("entries",mode);
      tx.onabort=()=>reject(tx.error || Error("History unavailable"));
      const request=fn(tx.objectStore("entries"));
      tx.oncomplete=()=>resolve(request?.result);
    });
  }
  function patch(id,changes){
    if(!id) return;
    return transaction(store=>{
      const req=store.get(id);
      req.onsuccess=()=>{ if(req.result) store.put({...req.result,...changes}); };
    });
  }
  async function begin(q,mode,existing){
    if(existing){
      await patch(existing,{mode,status:"Applying",error:""});
      return existing;
    }
    const id=crypto.randomUUID();
    const groups=q.rows || [{label:"",options:q.options}];
    const type=q.rows?"Matching":q.options.length===2 && q.options.map(x=>x.toLowerCase()).sort().join()==="false,true"?"True/False":"MCQ";
    await transaction(s=>s.add({id,time:new Date().toISOString(),mode,type,
      page:Number.isInteger(q.page)?q.page+1:null,question:q.question,groups,
      predicted:[],selected:[],verified:[],status:"Pending",error:""}));
    return id;
  }
  return {begin,patch,all:()=>transaction(s=>s.getAll(),"readonly"),
    remove:id=>transaction(s=>s.delete(id)),clear:()=>transaction(s=>s.clear())};
})();
function grade(row){
  if(!row.predicted.length) return row.error?"Failed":"Pending";
  if(!row.groups.every((_,i)=>row.verified[i])) return "Unreviewed";
  return row.groups.every((_,i)=>row.predicted[i]===row.verified[i])?"Correct":"Incorrect";
}
function mismatch(row){
  return row.predicted.length>0 && row.selected.some((x,i)=>x && x!==row.predicted[i]);
}
