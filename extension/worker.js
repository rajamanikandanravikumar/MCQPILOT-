importScripts("page.js");
importScripts("questions.js");
importScripts("records.js");
// Prefer session storage. If unavailable, a worker restart safely ends the run.
const session = chrome.storage?.session;
const temporary = new Map();
const active = new Map();
const get = async id => session ? (await session.get(String(id)))[id] : temporary.get(id);
const set = async (id,state) => {
  if (session) await session.set({[id]:state});
  else temporary.set(id,state);
  // An open popup receives live progress without accessing storage directly.
  chrome.runtime.sendMessage?.({type:"progress",id,running:state.running,
    message:state.message}).catch(()=>{}); // No popup open.
};

async function inspect(id,action="read",doc=null,snapshot=null,letter=null) {
  const target = doc ? {tabId:id,documentIds:[doc]} : {tabId:id};
  const [frame] = await chrome.scripting.executeScript({
    target,func:practicePage,args:[action,snapshot,letter]
  });
  if (!frame?.result || frame.result.error) throw Error(frame?.result?.error || "Cannot read this page.");
  return {...frame.result,doc:frame.documentId};
}

async function finish(id,message,abort=false) {
  if(abort) active.get(id)?.abort();
  active.delete(id);
  await set(id,{running:false,message});
  await chrome.action.setBadgeText({tabId:id,text:""}).catch(()=>{});
}

async function step(id,state) {
  if (active.has(id)) return;
  let entry, stage="Reading";
  const ctrl = new AbortController();
  active.set(id,ctrl);
  const alive = () => active.get(id)===ctrl && !ctrl.signal.aborted;
  try {
    const q = await inspect(id);
    if (!alive()) return;
    if (q.key!==state.key || q.page!==state.page || state.seen.includes(q.id))
      throw Error("Page or attempt changed unexpectedly. Stopped.");
    if (q.selected>=0) throw Error("Already answered. Your choice was preserved.");
    if (state.seen.length>=100) throw Error("Reached the 100-question limit.");
    const message = "Reading page " + (q.page+1) + "…";
    await set(id,{running:true,message,expires:Date.now()+35000});
    if (!alive()) return;
    await chrome.action.setBadgeText({tabId:id,text:"ON"});
    if (!alive()) return;
    const cached=state.prediction;
    const reuse=cached && JSON.stringify(payload(cached))===JSON.stringify(payload(q));
    entry=await Records.begin(q,state.once?"Answer & Next":"Auto",reuse?cached.entry:null);
    if (!alive()) return;
    stage="Predicting";
    let answer;
    if (reuse) {
      answer=cached.answer;
    } else {
      answer = await predictQuestion(payload(q),AbortSignal.any([ctrl.signal,AbortSignal.timeout(25000)]));
    }
    if (!alive()) return;
    if (!validAnswer(q,answer)) throw Error("Unexpected AI response.");
    stage="Selecting";
    await Records.patch(entry,{predicted:[answer].flat(),status:stage});
    if(!alive()) return;
    const result=await inspect(id,"select",q.doc,q,answer);
    await Records.patch(entry,{selected:result.observed,status:"Checking selection"});
    if(!result.ok) throw Error("Selection failed. Check the page.");
    if (!alive()) return;
    await set(id,{running:true,message:"Selected "+answer+". Checking Next…",expires:Date.now()+35000});
    await new Promise(resolve=>setTimeout(resolve,650));
    if (!alive()) return;
    const check=await inspect(id,"observe",q.doc,q,answer);
    const same=JSON.stringify(check.observed)===JSON.stringify([answer].flat());
    await Records.patch(entry,{selected:check.observed,status:same?"Selected":"Selection changed"});
    if(!alive()) return;
    if(!same) throw Error("Selection changed before navigation.");
    stage="Navigation";
    // Store the expected page before navigation, even if the popup has closed.
    const nextState={running:true,waiting:true,key:q.key,page:q.page+1,seen:[...state.seen,q.id],
      message:"Waiting for the next page…",expires:Date.now()+45000};
    if (state.once) nextState.once=true;
    await set(id,nextState);
    if (!alive()) return;
    await inspect(id,"next",q.doc,q,answer);
    if (alive() && state.once) await finish(id,"One question completed.");
  } catch (e) {
    if (alive()) {
      const error=e.name==="TypeError"?"Check that Flask is running.":e.message;
      if(entry) await Records.patch(entry,{status:stage==="Navigation"?"Selected":stage+" failed",error}).catch(()=>{});
      await finish(id,error);
    }
  } finally {
    if(ctrl.signal.aborted && entry) await Records.patch(entry,{status:"Stopped"}).catch(()=>{});
    if (alive()) active.delete(id);
  }
}

chrome.tabs.onUpdated.addListener(async (id,change)=>{
  if (change.status!=="complete") return;
  const state=await get(id);
  if (!state?.waiting) return;
  if (state.once) return finish(id,"One question completed.");
  if (Date.now()>state.expires) return finish(id,"Run expired. Start again.");
  // Allow the previous injection to return on very fast page loads.
  for(let i=0;i<20 && active.has(id);i++) await new Promise(r=>setTimeout(r,50));
  if ((await get(id))?.waiting && !active.has(id)) await step(id,state);
});
chrome.tabs.onRemoved.addListener(id=>{
  active.get(id)?.abort(); active.delete(id); temporary.delete(id); session?.remove(String(id));
});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if (sender.url!==chrome.runtime.getURL("popup.html")) return;
  (async()=>{
    const id=msg.id;
    if (msg.type==="stop") { await finish(id,"Paused. Review the current page.",true); return {}; }
    const state=await get(id);
    if (state?.running && state.expires<Date.now()) await finish(id,"Run expired. Start again.");
    else if (state?.running || active.has(id)) return {running:true,message:state?.message};
    const q=await inspect(id);
    if (msg.type==="preview") {
      const message = state?.message || "";
      return {q, message: q.selected < 0 && message.startsWith("Already answered") ? "" : message};
    }
    if (msg.type!=="start" || msg.doc!==q.doc) throw Error("Reopen the popup on the current practice page.");
    await set(id,{running:true,message:"Starting…",expires:Date.now()+35000});
    step(id,{key:q.key,page:q.page,seen:[],once:!!msg.once,prediction:msg.prediction});
    return {running:true};
  })().then(reply,e=>reply({error:e.message}));
  return true;
});
