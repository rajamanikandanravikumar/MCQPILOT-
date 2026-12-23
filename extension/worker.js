importScripts("page.js");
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

async function finish(id,message) {
  active.get(id)?.abort();
  active.delete(id);
  await set(id,{running:false,message});
  await chrome.action.setBadgeText({tabId:id,text:""}).catch(()=>{});
}

async function step(id,state) {
  if (active.has(id)) return;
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
    let answer;
    if (cached && cached.question===q.question && JSON.stringify(cached.options)===JSON.stringify(q.options)) {
      answer=cached.answer;
    } else {
      const response = await fetch("http://127.0.0.1:5000/answer",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({question:q.question,options:q.options}),
        signal:AbortSignal.any([ctrl.signal,AbortSignal.timeout(25000)])
      });
      if (!response.ok) throw Error("Flask returned HTTP "+response.status+". Check your terminal.");
      answer = (await response.json()).answer;
    }
    if (!alive()) return;
    if (!["A","B","C","D"].includes(answer)) throw Error("Unexpected AI response.");
    await inspect(id,"select",q.doc,q,answer);
    if (!alive()) return;
    await set(id,{running:true,message:"Selected "+answer+". Checking Next…",expires:Date.now()+35000});
    await new Promise(resolve=>setTimeout(resolve,650));
    if (!alive()) return;
    // Store the expected page before navigation, even if the popup has closed.
    const nextState={running:true,waiting:true,key:q.key,page:q.page+1,seen:[...state.seen,q.id],
      message:"Waiting for the next page…",expires:Date.now()+45000};
    if (state.once) nextState.once=true;
    await set(id,nextState);
    if (!alive()) return;
    await inspect(id,"next",q.doc,q,answer);
    if (alive() && state.once) await finish(id,"One question completed.");
  } catch (e) {
    if (alive()) await finish(id,e.name==="TypeError"?"Check that Flask is running.":e.message);
  } finally {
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
    if (msg.type==="stop") { await finish(id,"Paused. Review the current page."); return {}; }
    const state=await get(id);
    if (state?.running && state.expires<Date.now()) await finish(id,"Run expired. Start again.");
    else if (state?.running || active.has(id)) return {running:true,message:state?.message};
    const q=await inspect(id);
    if (msg.type==="preview") return {q,message:state?.message};
    if (msg.type!=="start" || msg.doc!==q.doc) throw Error("Reopen the popup on the current practice page.");
    await set(id,{running:true,message:"Starting…",expires:Date.now()+35000});
    step(id,{key:q.key,page:q.page,seen:[],once:!!msg.once,prediction:msg.prediction});
    return {running:true};
  })().then(reply,e=>reply({error:e.message}));
  return true;
});
