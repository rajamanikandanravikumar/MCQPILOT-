// Injected only into the user-selected tab. Re-read the DOM before every click.
function practicePage(action, snapshot, letter) {
  const clean = t => (t || "").replace(/[\u200b\ufeff]/g,"").replace(/\s+/g," ").trim();
  const visible = e => e.getClientRects().length && getComputedStyle(e).visibility === "visible";
  const url = new URL(location.href);
  const attempt = url.searchParams.get("attempt");
  const page = Number(url.searchParams.get("page") || 0);
  // Moodle themes vary in the tags used for the course and activity breadcrumbs.
  const headings = document.querySelectorAll(
    "h1,h2,.breadcrumb,.breadcrumb-item,[aria-label*='breadcrumb' i],#page-navbar," +
    "#page-header .page-header-headings,.page-context-header,.activity-header," +
    "#page-header a[href*='/course/view.php'],#page-header a[href*='/mod/quiz/view.php']"
  );
  const labels = [document.title,...Array.from(headings,e=>e.innerText || e.textContent)]
    .map(t=>clean(t).normalize("NFKC").replace(/[\u200c-\u200f\u2060\u00ad]/g,"")
      .replace(/[\u2010-\u2015\u2212]/g,"-"));
  const has = pattern => labels.some(text=>pattern.test(text));
  const aiSite = /^https:\/\/lms\d*\.ai\.saveetha\.in$/i.test(url.origin);
  const caCourse = has(/(?:^|[^a-z0-9])19\s*CS\s*305(?![a-z0-9])/i);
  const caQuiz = has(/\bMCQ\s*-\s*[I1]\s*\(\s*Unit\s*-\s*[1I]\s*\)/i);
  const dipCourse = has(/(?:^|[^a-z0-9])19\s*AI\s*406(?![a-z0-9])/i);
  const dipQuiz = has(/\bEXP\s*2\s*-?\s*VIVA\b/i);
  const cseSite = url.origin === "https://lms2.cse.saveetha.in";
  const campus = aiSite || cseSite;
  const practice = has(/\bpractice\s+quiz\b/i);
  const fail = error => ({error});
  if (!practice && !(campus && caCourse && caQuiz) && !(aiSite && dipCourse && dipQuiz)) {
    const course = caCourse ? "19CS305" : dipCourse ? "19AI406" : "no matching code";
    const activity = caQuiz ? "Unit 1 MCQ" : dipQuiz ? "EXP 2-VIVA" : "no matching title";
    return fail("Detection stopped. Site: " + url.hostname + (campus ? " (matched)" : " (unmatched)") +
      ". Course: " + course + ". Activity: " + activity + ".");
  }
  if (!url.pathname.endsWith("/mod/quiz/attempt.php") ||
      !/^\d+$/.test(attempt) || !Number.isSafeInteger(page) || page < 0)
    return fail("Open the Moodle attempt page with a valid attempt and page number.");
  const form = document.querySelector("form#responseform");
  const questions = form ? [...form.querySelectorAll(".que")].filter(visible) : [];
  if (questions.length !== 1) return fail("Expected one visible practice question.");
  const q = questions[0];
  const stem = q.querySelector(".qtext");
  const controls = selector=>[...q.querySelectorAll(selector)].filter(visible);
  // Moodle may check its hidden reset radio while the question is unanswered.
  // Filter once so extraction, selection and verification use identical indices.
  function isReset(r) {
    if (r.value === "-1" || /[_-]clear(?:choice)?$/i.test(r.id || "")) return true;
    const reset = ".qtype_multichoice_clearchoice, .qtype_truefalse_clearchoice, [data-action='clearchoice']";
    if (r.closest?.(reset)?.matches?.(reset)) return true;
    const labels = [r.getAttribute?.("aria-label"), r.labels?.[0]?.textContent, r.parentElement?.textContent];
    return labels.some(t => /^clear\s+my\s+choice\.?$/i.test(clean(t)));
  }
  const radios = controls('.answer input[type="radio"], .formulation input[type="radio"]').filter(r => !isReset(r));
  const menus = controls('.answer select, table select, .formulation select');
  if (!stem || q.querySelector('.answer input[type="checkbox"]') || (menus.length && radios.length))
    return fail("Unsupported question type. Review manually.");
  if (q.querySelector(".qtext img,.answer img,.qtext canvas,.answer canvas,.qtext video,.qtext audio"))
    return fail("This question contains media. Review it manually.");
  let prompt=stem.innerText;
  if(stem.querySelector("select")){
    const copy=stem.cloneNode(true);
    copy.querySelectorAll("select").forEach((menu,i)=>menu.replaceWith(" [blank "+(i+1)+"] "));
    copy.querySelectorAll("label.sr-only,label.visually-hidden").forEach(el=>el.remove());
    copy.querySelectorAll("br").forEach(el=>el.replaceWith("\n"));
    prompt=copy.textContent;
  }
  const question = prompt.replace(/[\u200b\ufeff]/g,"").trim();
  const key = url.origin + url.pathname + "?attempt=" + attempt;
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const valid = a=>a.length>=2 && a.length<=26 && a.every(Boolean) && new Set(a).size===a.length;
  if(!question) return fail("Missing question text.");
  let current,selected;
  const choices=[];
  if(menus.length){
    if(menus.length>50) return fail("Too many rows.");
    const rows=[];
    for(const menu of menus){
      if(menu.multiple || menu.matches(":disabled") || !menu.name) return fail("Unsupported dropdown.");
      const tr=menu.closest("tr");
      const node=tr?.querySelector("td.text,th.text,th[scope=row]") || tr?.cells[0] || menu.labels?.[0];
      const label=menus.length===1 ? question : stem.contains(menu) ? "[blank "+(rows.length+1)+"]" : clean(node?.innerText);
      if(!label || (menus.length>1 && !stem.contains(menu) && node?.contains(menu))) return fail("Cannot identify a dropdown row label.");
      const entries=Array.from(menu.options).filter((opt,i)=>!opt.disabled && !opt.hidden &&
        opt.value!=="" && !(i===0 && (/^(choose|select)( an option)?[.\s…]*$/i.test(clean(opt.text)))));
      const options=entries.map(opt=>clean(opt.text));
      if(!valid(options)) return fail("Each dropdown needs 2–26 distinct text choices.");
      choices.push(entries);
      rows.push({label,options});
    }
    current={key,page,id:menus[0].name,question,rows,names:menus.map(m=>m.name)};
    selected=menus.findIndex((m,i)=>choices[i].some(opt=>opt.selected));
  }else{
    if(radios.length<2 || radios.length>26 || !radios[0].name ||
       radios.some(r=>r.name!==radios[0].name || r.matches(":disabled")))
      return fail("Expected 2–26 single-choice options or matching dropdowns.");
    const options=radios.map(r=>{
      const row=r.closest(".r0, .r1") || r.labels?.[0] || r.parentElement;
      const label=clean(r.labels?.[0]?.innerText || r.getAttribute?.("aria-label"));
      if (/^(true|false)$/i.test(label)) return label;
      const content=row.querySelector(".flex-fill, .answertext");
      return content ? clean(content.innerText) :
        clean(row.innerText).replace(/^(?:\([A-Z]\)|[A-Z][.)])\s*/i,"");
    });
    if(!valid(options)) return fail("Missing or duplicate choices.");
    current={key,page,id:radios[0].name,question,options};
    selected=radios.findIndex(r=>r.checked);
  }
  if(action==="read") return {...current,selected};
  if(!snapshot || Object.keys(current).some(k=>JSON.stringify(current[k])!==JSON.stringify(snapshot[k])))
    return fail("Question changed. Stopped.");
  const answers=menus.length ? letter : [letter];
  const counts=menus.length ? choices.map(c=>c.length) : [radios.length];
  if(!Array.isArray(answers) || answers.length!==counts.length ||
     !answers.every((a,i)=>typeof a==="string" && a.length===1 && letters.slice(0,counts[i]).includes(a)))
    return fail("Invalid prediction. No changes made.");
  const indices=answers.map(a=>letters.indexOf(a));
  const matches=()=>menus.length ?
    menus.every((m,i)=>m.isConnected && choices[i][indices[i]].selected) :
    radios[indices[0]].checked;
  const observed=()=>menus.length ? choices.map(opts=>letters[opts.findIndex(o=>o.selected)] || null) :
    [letters[radios.findIndex(r=>r.checked)] || null];
  if(action==="observe") return {observed:observed()};
  if(action==="select"){
    if(selected>=0) return fail("Already answered. Your choices were preserved.");
    if(menus.length){
      for(const [i,menu] of menus.entries()){
        const opt=choices[i][indices[i]];
        if(!menu.isConnected || !menu.contains(opt) || menu.disabled || choices[i].some(o=>o.selected))
          return fail("Dropdown changed. Check all rows manually.");
        menu.selectedIndex=opt.index;
        for(const type of ["input","change"]) menu.dispatchEvent(new Event(type,{bubbles:true}));
      }
    }else radios[indices[0]].click();
    return {ok:matches(),observed:observed()};
  }
  if(action!=="next" || !matches()) return fail("Selection changed. Stopped.");
  const next = [...form.querySelectorAll('input[name="next"],button[name="next"]')]
    .filter(e=>visible(e) && e.form===form && !e.matches(':disabled,[aria-disabled="true"]') &&
      /^next (page|question)$/i.test(clean(e.innerText || e.value)));
  if (next.length!==1) return fail("Choice selected. No unique Next button. Review the page manually.");
  next[0].click();
  return {ok:true};
}
