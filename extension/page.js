// Injected only into the user-selected tab. Re-read the DOM before every click.
function practicePage(action, snapshot, letter) {
  const clean = t => (t || "").replace(/[\u200b\ufeff]/g,"").replace(/\s+/g," ").trim();
  const visible = e => e.getClientRects().length && getComputedStyle(e).visibility === "visible";
  const url = new URL(location.href);
  const attempt = url.searchParams.get("attempt");
  const page = Number(url.searchParams.get("page") || 0);
  const headings = document.querySelectorAll("h1,h2,.breadcrumb,[aria-label='breadcrumb' i],#page-navbar");
  const practice = [document.title,...Array.from(headings,e=>e.innerText)]
    .some(t=>/\bpractice\s+quiz\b/i.test(clean(t)));
  const fail = error => ({error});
  if (!practice || !url.pathname.endsWith("/mod/quiz/attempt.php") ||
      !/^\d+$/.test(attempt) || !Number.isSafeInteger(page) || page < 0)
    return fail("Open a Moodle page labelled Practice Quiz.");
  const form = document.querySelector("form#responseform");
  const questions = form ? [...form.querySelectorAll(".que")].filter(visible) : [];
  if (questions.length !== 1) return fail("Expected one visible practice question.");
  const q = questions[0];
  const stem = q.querySelector(".qtext");
  const radios = [...q.querySelectorAll('.answer input[type="radio"]')].filter(visible);
  if (!stem || radios.length !== 4 || !radios[0].name ||
      radios.some(r=>r.name!==radios[0].name || r.matches(":disabled")))
    return fail("Expected four enabled choices and a question.");
  if (q.querySelector(".qtext img,.answer img,.qtext canvas,.answer canvas,.qtext video,.qtext audio"))
    return fail("This question contains media. Review it manually.");
  const question = clean(stem.innerText);
  const options = radios.map(r=>{
    const row = r.closest(".r0, .r1") || r.labels?.[0] || r.parentElement;
    const content = row.querySelector(".flex-fill, .answertext");
    return content ? clean(content.innerText) :
      clean(row.innerText).replace(/^(?:\([A-D]\)|[A-D][.)])\s*/i,"");
  });
  if (!question || options.some(o=>!o) || new Set(options).size!==4)
    return fail("Missing or duplicate option text. Review manually.");
  const key = url.origin + url.pathname + "?attempt=" + attempt;
  const current = {key,page,id:radios[0].name,question,options};
  const selected = radios.findIndex(r=>r.checked);
  if (action==="read") return {...current,selected};
  if (!snapshot || !["key","page","id","question"].every(k=>current[k]===snapshot[k]) ||
      !options.every((o,i)=>o===snapshot.options[i])) return fail("Question changed. Stopped.");
  const index = ["A","B","C","D"].indexOf(letter);
  if (index<0) return fail("Invalid prediction.");
  if (action==="select") {
    if (selected>=0) return fail("Already answered. Your choice was preserved.");
    radios[index].click();
    return radios[index].checked ? {ok:true} : fail("Could not confirm selection.");
  }
  if (action!=="next" || selected!==index) return fail("Selection changed. Stopped.");
  const next = [...form.querySelectorAll('input[name="next"],button[name="next"]')]
    .filter(e=>visible(e) && e.form===form && !e.matches(':disabled,[aria-disabled="true"]') &&
      /^next (page|question)$/i.test(clean(e.innerText || e.value)));
  if (next.length!==1) return fail("Choice selected. No unique Next button. Review the page manually.");
  next[0].click();
  return {ok:true};
}
