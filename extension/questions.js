// Shared by the popup and background worker.
const letters="ABCDEFGHIJKLMNOPQRSTUVWXYZ";
function payload(q) {
  return q.rows ? {question:q.question,rows:q.rows} : {question:q.question,options:q.options};
}
function validAnswer(q, answer) {
  const groups=q.rows ? q.rows.map(r=>r.options) : [q.options];
  const answers=q.rows ? answer : [answer];
  return Array.isArray(answers) && groups.length===answers.length && groups.every((opts,i)=>{
    const a=answers[i];
    return typeof a==="string" && a.length===1 && letters.slice(0,opts.length).includes(a);
  });
}
function parseMCQ(text) {
  const lines=text.split(/[\r\n\u2028\u2029]+/).map(s=>s.trim()).filter(Boolean);
  if(lines.length<3) throw Error("Include a question and at least two choices.");
  const marker=/^(?:\(([A-Z])\)|([A-Z])[.)])\s*/i;
  const groups=[[lines[0]]];
  const rest=lines.slice(1);
  if(!rest.some(line=>marker.test(line))) {
    if(rest.length>26) throw Error("Use up to 26 choices.");
    return {question:lines[0],options:rest};
  }
  for(const line of rest){
    const match=line.match(marker);
    if(match){
      if((match[1]||match[2]).toUpperCase()!==letters[groups.length-1])
        throw Error("Label options in order starting with A.");
      groups.push([]);
    }
    const part=match?line.slice(match[0].length).trim():line;
    if(part) groups.at(-1).push(part);
  }
  const [question,...options]=groups.map(parts=>parts.join(" "));
  if(options.length<2 || options.some(o=>!o)) throw Error("Include text for every choice.");
  return {question,options};
}

// Prefer native matching. Older Flask versions may accept only flat options.
async function predictQuestion(data,signal){
  const send=body=>fetch("http://127.0.0.1:5000/answer",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body),signal
  });
  async function read(response,expected,where){
    if(!response.ok) throw Error(where+" returned HTTP "+response.status+". Check Flask.");
    const {answer}=await response.json();
    if(!validAnswer(expected,answer)) throw Error(where+" returned an invalid choice.");
    return answer;
  }
  const rows=data.rows;
  if(!rows || rows.length!==1){
    const response=await send(data);
    if(!rows || response.status!==400) return read(response,data,"Flask");
  }
  const answers=[];
  for(const [i,row] of rows.entries()){
    const question=row.label===data.question ? data.question :
      data.question+"\nChoose the best match for: "+row.label;
    const single={question,options:row.options};
    answers.push(await read(await send(single),single,"Dropdown "+(i+1)));
  }
  return answers;
}
