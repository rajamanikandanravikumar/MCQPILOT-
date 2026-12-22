const field = document.querySelector("#mcq");
const button = document.querySelector("#ask");
const output = document.querySelector("output");

// Read only highlighted text. The user reviews it before anything is sent.
async function readSelection() {
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    const [frame] = await chrome.scripting.executeScript({
      target: {tabId: tab.id},
      func: () => window.getSelection().toString()
    });
    if (!field.value && frame.result) field.value = frame.result.trim();
  } catch {
    // Chrome blocks script injection on some pages. Pasting still works.
  }
}
readSelection();

function parseMCQ(text) {
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (lines.length !== 5) throw Error("Use five lines. Put the question first, then each of the four choices on its own line.");
  const question = lines[0];
  const options = lines.slice(1).map((s, i) => {
    const label = s.match(/^(?:\(([A-D])\)|([A-D])[.)])\s*/i);
    if (!label) return s;
    if ((label[1] || label[2]).toUpperCase() !== "ABCD"[i]) throw Error("Put choices in A to D order.");
    return s.slice(label[0].length).trim();
  });
  if (options.some(s => !s)) throw Error("Fill in all four choices.");
  return {question, options};
}

field.oninput = () => output.textContent = "";
button.onclick = async () => {
  button.disabled = true;
  field.readOnly = true;
  output.className = "";
  output.textContent = "Checking…";
  try {
    const data = parseMCQ(field.value);
    const response = await fetch("http://127.0.0.1:5000/answer", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) throw Error("Flask returned HTTP " + response.status + ". Check the server terminal.");
    const {answer} = await response.json();
    const index = ["A","B","C","D"].indexOf(answer);
    if (index < 0) throw Error("Expected an answer from A to D.");
    output.textContent = "Predicted answer · " + answer + ". " + data.options[index];
  } catch (error) {
    output.className = "error";
    output.textContent = error.name === "TimeoutError" ? "Request timed out. Try again." :
      error instanceof TypeError ? "Check that Flask is running on 127.0.0.1:5000." : error.message;
  } finally {
    field.readOnly = false;
    button.disabled = false;
  }
};
