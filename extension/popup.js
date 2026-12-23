const field = document.querySelector("#mcq");
const button = document.querySelector("#ask");
const advance = document.querySelector("#advance");
const output = document.querySelector("output");
let detected, sourcePage;
const run = document.querySelector("#run");
let tab, doc, captured, prediction, running=false;
const send = (type,once=false)=>chrome.runtime.sendMessage({type,id:tab.id,doc,once,prediction});
function show(state) {
  running = !!state.running;
  if (running) { field.value=""; detected=null; prediction=null; doc=null; }
  run.textContent = running ? "Stop auto mode" : "Start auto mode";
  run.classList.toggle("stop",running);
  field.readOnly = running || !!detected?.rows;
  button.disabled = running;
  advance.hidden = running;
  if (state.message) output.textContent = state.message;
  advance.disabled = run.disabled = !running && (!doc || captured!==field.value);
}
show({});
async function load() {
  [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const res=await send("preview");
  if (res.q) {
    doc=res.q.doc; sourcePage=res.q.page;
    detected=payload(res.q);
    prediction=null;
    const format=opts=>opts.map((o,i)=>letters[i]+". "+o).join("\n");
    captured=detected.question+"\n"+(detected.rows ?
      detected.rows.map(r=>r.label+"\n"+format(r.options)).join("\n\n") : format(detected.options));
    field.value=captured;
  } else if (!res.running) {
    doc=null; detected=null; field.value="";
    try {
      const [frame]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>window.getSelection().toString()});
      if (!field.value) field.value=frame.result.trim();
    } catch {}
  }
  if (res.q && !res.message) output.textContent = "";
  show(res);
  if(res.error) output.textContent=res.error+" Manual analysis is available.";
}
load().catch(()=>{output.textContent="Reopen the popup or use manual analysis.";});
chrome.runtime.onMessage.addListener((state,sender)=>{
  if (sender.id===chrome.runtime.id && state.type==="progress" && state.id===tab?.id) {
    show(state);
    if(!state.running) load().catch(()=>{});
  }
});
async function control(once) {
  run.disabled=advance.disabled=true;
  try {
    const result=await send(running?"stop":"start",once);
    if (result.error) throw Error(result.error);
    if (result.running) show(result);
  } catch(e) {show({message:e.message});}
}
run.onclick=()=>control(false);
advance.onclick=()=>control(true);
field.oninput=()=>{prediction=null;output.textContent="";show({});};
button.onclick=async()=>{
  button.disabled=advance.disabled=run.disabled=field.readOnly=true;
  output.textContent="Checking…";
  let entry;
  try {
    const data=detected && field.value===captured ? detected : parseMCQ(field.value);
    entry=await Records.begin({...data,page:captured===field.value?sourcePage:null},"Analyse");
    const answer=await predictQuestion(data,AbortSignal.timeout(30000));
    
    if(!validAnswer(data,answer)) throw Error("Unexpected AI response.");
    await Records.patch(entry,{predicted:[answer].flat(),status:"Analysed"});
    if (captured===field.value) prediction={...data,answer,entry};
    output.textContent=data.rows ?
      data.rows.map((row,i)=>row.label+" → "+row.options[letters.indexOf(answer[i])]).join("\n") :
      "Predicted answer · "+answer+". "+data.options[letters.indexOf(answer)];
  } catch(e) {
    const error=e.name==="TypeError"?"Check that Flask is running.":e.message;
    output.textContent=error;
    await Records.patch(entry,{status:"Failed",error}).catch(()=>{output.textContent+=" History unavailable.";});
  }
  finally {show({});}
};

const statusLine=document.querySelector("#status");
fetch("http://127.0.0.1:5000/",{cache:"no-store",signal:AbortSignal.timeout(4000)})
  .then(r=>r.json()).then(data=>{
    statusLine.textContent=data.version==="0.4.1" ? "Flask 0.4.1 connected · 2–26 choices or matching" :
      "Different backend detected. Stop the old server and run app_v041.py.";
  }).catch(()=>{statusLine.textContent="Flask offline. Run app_v041.py in your project folder.";});
