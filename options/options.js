import {portalPattern, selectorFields} from "../lib/portal.js";
import {pickElement} from "../content/picker.js";
import {readSettings, send} from "../lib/storage.js";

const form = document.querySelector("#github");
const status = document.querySelector("#status");
const save = form.querySelector("button");
const settings = await readSettings();
form.elements.repository.value = settings.repository;
form.elements.token.value = settings.token;
form.elements.enabled.checked = settings.enabled;
save.disabled = false;

form.addEventListener("submit", async event => {
  event.preventDefault();
  save.disabled = true;
  try {
    await send({type: "settings", settings: {
      repository: form.elements.repository.value.trim(),
      token: form.elements.token.value.trim(),
      enabled: form.elements.enabled.checked
    }});
    status.textContent = "Settings saved.";
  } catch (error) {
    status.textContent = error.message;
  } finally {
    save.disabled = false;
  }
});


const portalForm = document.querySelector("#portal");
const portalStatus = document.querySelector("#portal-status");
const selectorList = document.querySelector("#selectors");
const tabRow = document.querySelector("#picker-tab-row");
const tabSelect = document.querySelector("#picker-tab");
const {portal} = await chrome.storage.local.get({portal: null});

for (const [name, labelText] of selectorFields) {
  const row = selectorList.appendChild(document.createElement("div"));
  row.className = "selector-row";
  const label = row.appendChild(document.createElement("label"));
  label.textContent = `${labelText} selector`;
  const input = label.appendChild(document.createElement("input"));
  input.name = name;
  input.required = true;
  input.spellcheck = false;
  input.value = portal?.[name] ?? "";
  const button = row.appendChild(document.createElement("button"));
  button.type = "button";
  button.textContent = "Pick";
  button.setAttribute("aria-label", `Pick ${labelText.toLowerCase()}`);
  button.addEventListener("click", () => pickField(labelText, input));
}
portalForm.elements.address.value = portal?.origin ?? "";
if (portal) {
  portalForm.elements.successText.value = portal.successText;
  portalForm.elements.pendingText.value = portal.pendingText.join("\n");
  portalForm.elements.autoPush.checked = portal.autoPush;
}

function portalOrigin() {
  const url = new URL(portalForm.elements.address.value.trim());
  if (url.username || url.password) throw new Error("Enter a portal URL without credentials.");
  return url.origin;
}

let picking = false;
async function pickField(label, input) {
  if (picking) return;
  picking = true;
  const controls = Array.from(selectorList.querySelectorAll("button"));
  controls.forEach(button => { button.disabled = true; });
  let settingsTab;
  let portalTab;
  try {
    const origin = portalOrigin();
    const pattern = portalPattern(origin);
    if (!await chrome.permissions.request({origins: [pattern]})) {
      throw new Error("Portal access was declined.");
    }
    const tabs = await chrome.tabs.query({url: pattern});
    const chosen = tabs.find(tab => String(tab.id) === tabSelect.value);
    tabSelect.replaceChildren(new Option("Choose a tab", ""), ...tabs.map(tab =>
      new Option(tab.title || tab.url, String(tab.id))));
    tabSelect.value = chosen ? String(chosen.id) : "";
    tabRow.hidden = tabs.length < 2;
    portalTab = chosen ?? (tabs.length === 1 ? tabs[0] : null);
    if (!tabs.length) throw new Error("Open a coding problem on this portal, then click Pick again.");
    if (!portalTab) throw new Error("Choose your coding problem tab, then click Pick again.");

    settingsTab = await chrome.tabs.getCurrent();
    await chrome.tabs.update(portalTab.id, {active: true});
    if (portalTab.windowId !== settingsTab?.windowId) {
      await chrome.windows.update(portalTab.windowId, {focused: true});
    }
    const [{result}] = await chrome.scripting.executeScript({
      target: {tabId: portalTab.id}, func: pickElement, args: [label, origin]
    });
    if (result) input.value = result;
    portalStatus.textContent = result ? `${label} selected.` : "Selection cancelled.";
  } catch (error) {
    portalStatus.textContent = error.message;
  } finally {
    picking = false;
    controls.forEach(button => { button.disabled = false; });
    if (settingsTab && portalTab) {
      await chrome.tabs.update(settingsTab.id, {active: true}).catch(() => {});
      if (portalTab.windowId !== settingsTab.windowId) {
        await chrome.windows.update(settingsTab.windowId, {focused: true}).catch(() => {});
      }
    }
  }
}

const normalize = value => value.trim().replace(/\s+/g, " ").toLowerCase();
portalForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (picking) return;
  const button = portalForm.querySelector('button[type="submit"]');
  const values = Object.fromEntries(new FormData(portalForm));
  button.disabled = true;
  try {
    const profile = {
      origin: portalOrigin(),
      autoPush: portalForm.elements.autoPush.checked,
      successText: normalize(values.successText),
      pendingText: values.pendingText.split("\n").map(normalize).filter(Boolean)
    };
    if (!profile.successText || profile.pendingText.includes(profile.successText)) {
      throw new Error("Enter distinct accepted and pending result text.");
    }
    for (const [name, label] of selectorFields) {
      profile[name] = values[name].trim();
      try {
        document.querySelector(profile[name]);
      } catch {
        throw new Error(`${label} needs a valid CSS selector.`);
      }
    }
    const origins = [portalPattern(profile.origin)];
    if (!await chrome.permissions.request({origins})) throw new Error("Portal access was declined.");
    await send({type: "save-portal", profile});
    portalStatus.textContent = "Portal saved. Reload the coding problem page, then use Read current problem in the popup to verify capture.";
  } catch (error) {
    portalStatus.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
