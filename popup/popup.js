import {languages, portalLanguage} from "../lib/utils.js";
import {readJobs, readSettings, send} from "../lib/storage.js";

const form = document.querySelector("form");
const status = document.querySelector("#status");
const history = document.querySelector("#history");
const portalStatus = document.querySelector("#portal-status");
const push = document.querySelector("#push");
let busy = false;
let refreshVersion = 0;

for (const language of Object.keys(languages)) {
  form.elements.language.add(new Option(language, language));
}

document.querySelector("#settings").addEventListener("click", () => chrome.runtime.openOptionsPage());

async function refresh() {
  const version = ++refreshVersion;
  const [settings, jobs, portal] = await Promise.all([readSettings(), readJobs(), chrome.storage.local.get("portalStatus")]);
  if (version !== refreshVersion) return;
  push.disabled = busy || !settings.enabled;
  portalStatus.textContent = portal.portalStatus ?? "";
  history.replaceChildren();
  const current = jobs.filter(job => job.repository === settings.repository).reverse();
  if (!current.length) {
    const item = history.appendChild(document.createElement("li"));
    item.textContent = "No uploads for this repository yet.";
  }
  for (const job of current) {
    const item = history.appendChild(document.createElement("li"));
    item.textContent = `${job.path} · ${job.status}. ${job.message} `;
    if (job.url) {
      const link = item.appendChild(document.createElement("a"));
      link.href = job.url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = "View commit";
    }
    if (settings.enabled && ["queued", "failed"].includes(job.status)) {
      const retry = item.appendChild(document.createElement("button"));
      retry.type = "button";
      retry.textContent = "Retry";
      retry.disabled = busy;
      retry.addEventListener("click", () => run({type: "retry", id: job.id}));
    }
  }
  if (!settings.enabled) status.textContent = "Uploads are off. Enable them in Settings.";
}

async function run(message) {
  if (busy) return;
  busy = true;
  push.disabled = true;
  status.textContent = "Processing upload…";
  try {
    status.textContent = (await send(message)).message;
  } catch (error) {
    status.textContent = error.message;
  } finally {
    busy = false;
    await refresh();
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  void run({type: "upload", ...Object.fromEntries(new FormData(form))});
});

chrome.storage.onChanged.addListener(() => void refresh());
void refresh();


document.querySelector("#read").addEventListener("click", async () => {
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    const result = await chrome.tabs.sendMessage(tab.id, {type: "portal-preview"}, {frameId: 0});
    form.elements.title.value = result.title;
    form.elements.code.value = result.code;
    const language = portalLanguage(result.language);
    form.elements.language.value = language ?? "";
    const missing = [
      !result.title && "title", !result.code.trim() && "code", !language && "supported language",
      !result.submitFound && "submit button"
    ].filter(Boolean);
    status.textContent = missing.length
      ? `Check the portal selectors. Missing: ${missing.join(", ")}.`
      : `Problem captured. Judge result: ${result.verdict || "none yet"}.`;
  } catch {
    status.textContent = "Open a configured coding problem page and reload it before reading.";
  }
});
