const by=id=>document.getElementById(id);
const abc="ABCDEFGHIJKLMNOPQRSTUVWXYZ";
let data=[],shown=[],limit=30;
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null) node.textContent=text;
  if(cls) node.className=cls;
  return node;
}
const choice=(group,letter)=>letter?letter+". "+group.options[abc.indexOf(letter)]:"—";
const note=r=>[r.error,mismatch(r)?"Selection differs from the prediction.":""].filter(Boolean).join(" ");
function fail(e){by("notice").textContent="History error. "+e.message;}
async function refresh(){
  data=(await Records.all()).sort((a,b)=>b.time.localeCompare(a.time));
  render();
}
function card(row){
  const article=el("article"), top=el("div",null,"top");
  const result=grade(row);
  const del=el("button","Delete","danger");
  del.onclick=async()=>{
    if(!confirm("Delete this history entry?")) return;
    try{await Records.remove(row.id);await refresh();}catch(e){fail(e);}
  };
  top.append(el("span",result,"badge "+result),el("span",[new Date(row.time).toLocaleString(),row.type,
    row.page?"Page "+row.page:null,row.mode,row.status].filter(Boolean).join(" · "),"meta"),del);
  article.append(top,el("h2",row.question));
  if(note(row)) article.append(el("p",note(row),"warning"));
  row.groups.forEach((group,i)=>{
    const d=el("details"),list=el("ol");list.type="A";
    d.append(el("summary",(group.label?group.label+" · ":"")+group.options.length+" choices"),list);
    for(const opt of group.options) list.append(el("li",opt));
    const grid=el("div",null,"grid");
    for(const [title,letter] of [["AI predicted",row.predicted[i]],["Observed on page",row.selected[i]]]){
      const cell=el("div");cell.append(el("small",title),el("span",choice(group,letter)));grid.append(cell);
    }
    const label=el("label"),select=el("select");
    label.append(el("small","Verified answer"),select);
    select.add(new Option("Choose from answer key",""));
    group.options.forEach((o,n)=>select.add(new Option(choice(group,abc[n]),abc[n])));
    select.value=row.verified[i]||"";
    select.onchange=async()=>{
      const old=row.verified[i];row.verified[i]=select.value;
      try{await Records.patch(row.id,{verified:row.verified});render();}
      catch(e){row.verified[i]=old;select.value=old||"";fail(e);}
    };
    grid.append(label);article.append(d,grid);
  });
  return article;
}
function render(){
  const query=by("search").value.trim().toLowerCase(),type=by("type").value,filter=by("filter").value;
  shown=data.filter(r=>(type==="All types"||r.type===type) &&
    (filter==="All results"||grade(r)===filter||(filter==="Selection mismatch"&&mismatch(r))||(filter==="With notes"&&note(r))) &&
    [r.question,...r.groups.flatMap(g=>[g.label,...g.options])].join(" ").toLowerCase().includes(query));
  const correct=shown.filter(r=>grade(r)==="Correct").length;
  const reviewed=correct+shown.filter(r=>grade(r)==="Incorrect").length;
  by("summary").replaceChildren();
  for(const [title,value] of [["Prediction accuracy",reviewed?(100*correct/reviewed).toFixed(1)+"%":"—"],["Correct / reviewed",correct+" / "+reviewed],["Selection mismatches",shown.filter(mismatch).length],["Total in view",shown.length]]){
    const tile=el("div",title);tile.append(el("strong",value));by("summary").append(tile);
  }
  by("notice").textContent=data.length?"Showing "+Math.min(limit,shown.length)+" of "+shown.length+" matching entries. Downloads include all filtered rows. Refresh for new results.":"No history yet. Analyse a practice question to start.";
  by("entries").replaceChildren(...shown.slice(0,limit).map(card));
  by("more").hidden=shown.length<=limit;
  by("json").disabled=by("csv").disabled=!shown.length;
  by("clear").disabled=!data.length;
}
function csv(rows){
  const columns=["ID","Time UTC","Mode","Page","Type","Question","Row","Choices","AI predicted","Observed on page","Verified","Overall result","Selection mismatch","Status","Note"];
  const lines=[columns];
  for(const r of rows) r.groups.forEach((g,i)=>lines.push([r.id,r.time,r.mode,r.page,r.type,r.question,g.label,
    g.options.map((_,j)=>choice(g,abc[j])).join(" | "),choice(g,r.predicted[i]),choice(g,r.selected[i]),choice(g,r.verified[i]),
    grade(r),mismatch(r)?"Yes":"No",r.status,r.error]));
  const quote=v=>{
    let s=String(v??"");
    if(/^\s*[=+@-]|^[\t\r\n]/.test(s)) s="'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return "\uFEFF"+lines.map(line=>line.map(quote).join(",")).join("\r\n");
}
function download(kind){
  const json=kind==="json";
  const body=json?JSON.stringify(shown.map(r=>({...r,result:grade(r),mismatch:mismatch(r)})),null,2):csv(shown);
  const a=el("a");
  a.href=URL.createObjectURL(new Blob([body],{type:json?"application/json":"text/csv;charset=utf-8"}));
  a.download="MCQPilot-history-"+new Date().toISOString().slice(0,10)+"."+kind;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
for(const id of ["search","type","filter"]) by(id).oninput=()=>{limit=30;render();};
for(const kind of ["csv","json"]) by(kind).onclick=()=>download(kind);
by("more").onclick=()=>{limit+=30;render();};
by("refresh").onclick=()=>refresh().catch(fail);
by("clear").onclick=async()=>{
  if(!confirm("Permanently delete ALL stored questions, including entries hidden by filters?"))return;
  try{await Records.clear();await refresh();}catch(e){fail(e);}
};
refresh().catch(fail);
