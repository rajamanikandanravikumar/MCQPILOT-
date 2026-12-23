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
  const campus = /^https:\/\/lms\d*\.ai\.saveetha\.in$/i.test(url.origin);
  const caCourse = has(/(?:^|[^a-z0-9])19\s*CS\s*305(?![a-z0-9])/i);
  const caQuiz = has(/\bMCQ\s*-\s*[I1]\s*\(\s*Unit\s*-\s*[1I]\s*\)/i);
  const dipCourse = has(/(?:^|[^a-z0-9])19\s*AI\s*406(?![a-z0-9])/i);
  const dipQuiz = has(/\bEXP\s*2\s*-?\s*VIVA\b/i);
  const practice = has(/\bpractice\s+quiz\b/i);
  const fail = error => ({error});
  if (!practice && !(campus && ((caCourse && caQuiz) || (dipCourse && dipQuiz)))) {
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
  const radios = [...q.querySelectorAll('.answer input[type="radio"]')].filter(visible);
  if (!stem || radios.length !== 4 || !radios[0].name ||
      radios.some(r=>r.name!==radios[0].name || r.matches(":disabled")))
    return fail("Expected four enabled choices and a question.");
  if (q.querySelector(".qtext img,.answer img,.qtext canvas,.answer canvas,.qtext video,.qtext audio"))
    return fail("This question contains media. Review it manually.");
  // Preserve code line breaks and indentation when sending the question.
  const question = stem.innerText.replace(/[\u200b\ufeff]/g,"").trim();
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
