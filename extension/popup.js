const field = document.querySelector("#mcq");
const button = document.querySelector("#ask");
const advance = document.querySelector("#advance");
const output = document.querySelector("output");
function parseMCQ(text) {
  const lines = text.split(/[\r\n\u2028\u2029]+/).map(s => s.trim()).filter(Boolean);
  // The first line starts the question. Each label starts a new choice,
  // even when its text starts on the following line.
  const label = /^(?:\(([A-D])\)|([A-D])[.)])\s*/i;
  const rest = lines.slice(1);
  if (!rest.some(line => label.test(line))) {
    if (lines.length !== 5) throw Error("Include a question and four choices. For multiline text, label choices A. through D.");
    return {question: lines[0], options: rest};
  }

  const groups = [[lines[0]]];
  for (const line of rest) {
    const match = line.match(label);
    if (match) {
      const letter = (match[1] || match[2]).toUpperCase();
      if (letter !== "ABCD"[groups.length - 1]) {
        throw Error("Select one question with choices A, B, C and D in order.");
      }
      groups.push([]);
    }
    const part = match ? line.slice(match[0].length).trim() : line;
    if (part) groups[groups.length - 1].push(part);
  }
  const [question, ...options] = groups.map(parts => parts.join(" "));
  if (options.length !== 4 || options.some(s => !s)) {
    throw Error("Include text for all four choices, A through D.");
  }
  return {question, options};
}

const run = document.querySelector("#run");
let tab, doc, captured, prediction, running=false;
const send = (type,once=false)=>chrome.runtime.sendMessage({type,id:tab.id,doc,once,prediction});
function show(state) {
  running = !!state.running;
  run.textContent = running ? "Stop auto mode" : "Start auto mode";
  run.classList.toggle("stop",running);
  field.readOnly = running;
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
    doc=res.q.doc;
    captured=[res.q.question,...res.q.options.map((o,i)=>"ABCD"[i]+". "+o)].join("\n");
    if (!field.value || field.readOnly) field.value=captured;
  } else if (!res.running) {
    doc=null;
    try {
      const [frame]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>window.getSelection().toString()});
      if (!field.value) field.value=frame.result.trim();
    } catch {}
  }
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
  try {
    const data=parseMCQ(field.value);
    const response=await fetch("http://127.0.0.1:5000/answer",{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(data),signal:AbortSignal.timeout(30000)
    });
    if(!response.ok) throw Error("Flask returned HTTP "+response.status);
    const {answer}=await response.json();
    const i=["A","B","C","D"].indexOf(answer);
    if(i<0) throw Error("Unexpected AI response.");
    if (captured===field.value) prediction={...data,answer};
    output.textContent="Predicted answer · "+answer+". "+data.options[i];
  } catch(e) {output.textContent=e.name==="TypeError"?"Check that Flask is running.":e.message;}
  finally {show({});}
};
