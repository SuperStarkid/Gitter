import {commitSolution} from "../lib/github.js";
import {readJobs, readSettings} from "../lib/storage.js";
import {portalLanguage, solutionPath} from "../lib/utils.js";

import {portalPattern, portalScript, selectorFields} from "../lib/portal.js";

const alarm = "retry-uploads";
let pending = Promise.resolve();

function serialize(task) {
  const next = pending.then(task);
  pending = next.catch(() => {});
  return next;
}

async function schedule(jobs) {
  const settings = await readSettings();
  const times = jobs.filter(job => job.status === "queued" && job.repository === settings.repository)
    .map(job => job.nextAt);
  if (settings.enabled && times.length) {
    await chrome.alarms.create(alarm, {when: Math.max(Date.now() + 30000, Math.min(...times))});
  } else {
    await chrome.alarms.clear(alarm);
  }
}

async function processNext(jobs, preferred) {
  const settings = await readSettings();
  const job = settings.enabled && jobs.find(item => (!preferred || item === preferred) && item.status === "queued" &&
    item.repository === settings.repository && item.nextAt <= Date.now());
  if (!job) return;
  try {
    Object.assign(job, await commitSolution(settings, job));
    delete job.code;
  } catch (error) {
    job.message = error.message;
    job.status = error.retry ? "queued" : "failed";
    job.attempts += 1;
    job.nextAt = Date.now() + Math.min(3600000, 30000 * 2 ** Math.min(job.attempts - 1, 7));
  }
  await chrome.storage.local.set({jobs});
  return job;
}

async function readPortal() {
  return (await chrome.storage.local.get({portal: null})).portal;
}

async function updatePortalScript(profile) {
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ids: [portalScript]});
  if (!profile || !await chrome.permissions.contains({origins: [portalPattern(profile.origin)]})) {
    if (registered) await chrome.scripting.unregisterContentScripts({ids: [portalScript]});
    return;
  }
  const script = {
    id: portalScript, matches: [portalPattern(profile.origin)], js: ["content/detector.js"],
    runAt: "document_idle"
  };
  if (registered) await chrome.scripting.updateContentScripts([script]);
  else await chrome.scripting.registerContentScripts([script]);
}

async function handlePortal(message, sender) {
  const profile = await readPortal();
  if (!profile || !sender.tab || sender.frameId !== 0 || sender.origin !== profile.origin ||
      !await chrome.permissions.contains({origins: [portalPattern(profile.origin)]})) {
    throw new Error("This page is not configured for automatic uploads.");
  }
  if (message.type === "portal-profile") return {profile};
  if (message.revision !== profile.revision) throw new Error("Reload the portal to use your updated settings.");
  if (message.type === "portal-status" || !profile.autoPush) {
    const status = message.type === "portal-status" ? message.message : "Accepted submission detected. Turn on automatic push to sync future submissions.";
    await chrome.storage.local.set({portalStatus: String(status).slice(0, 250)});
    return {};
  }
  const result = await handle({...message, type: "upload", language: portalLanguage(message.language)});
  await chrome.storage.local.set({portalStatus: result.message});
  return result;
}

async function handle(message) {
  const settings = await readSettings();
  const jobs = await readJobs();
  if (message.type === "save-portal") {
    const {origin, autoPush, successText, pendingText} = message.profile;
    const pattern = portalPattern(origin);
    if (!await chrome.permissions.contains({origins: [pattern]})) {
      throw new Error("Grant access to the portal before saving.");
    }
    const profile = {origin, autoPush, successText, pendingText, revision: crypto.randomUUID()};
    if (!successText || !Array.isArray(pendingText)) throw new Error("Enter the exact accepted result text.");
    for (const [key] of selectorFields) {
      if (!message.profile[key]) throw new Error("Fill in every portal selector.");
      profile[key] = message.profile[key];
    }
    const previous = await readPortal();
    await updatePortalScript(profile);
    await chrome.storage.local.set({portal: profile, portalStatus: ""});
    if (previous && previous.origin !== origin) {
      await chrome.permissions.remove({origins: [portalPattern(previous.origin)]});
    }
    return {};
  }
  if (message.type === "settings") {
    const {repository, token, enabled} = message.settings;
    if (repository && (!/^[a-z\d][a-z\d-]*\/[a-z\d_.-]+$/i.test(repository) || /\/\.{1,2}$/.test(repository))) {
      throw new Error("Enter the repository as owner/repository.");
    }
    if (token && !token.startsWith("github_pat_")) throw new Error("Enter a fine-grained GitHub token.");
    if (enabled && (!repository || !token)) throw new Error("Enter a repository and token before enabling uploads.");
    await chrome.storage.local.set({settings: {repository, token, enabled}});
    await schedule(jobs);
    return {};
  }
  if (!settings.enabled) throw new Error("Enable uploads in Settings first.");

  let job;
  if (message.type === "upload") {
    const {title, language, code} = message;
    if (!code.trim() || new TextEncoder().encode(code).length > 950000) {
      throw new Error("Enter code under 950 KB.");
    }
    job = {
      id: crypto.randomUUID(), repository: settings.repository,
      path: solutionPath(title, language), code, status: "queued",
      attempts: 0, nextAt: Date.now(), message: "Waiting to upload."
    };
    jobs.push(job);
  } else if (message.type === "retry") {
    job = jobs.find(item => item.id === message.id && item.repository === settings.repository &&
      ["failed", "queued"].includes(item.status));
    if (!job) throw new Error("This upload cannot be retried for the current repository.");
    Object.assign(job, {status: "queued", attempts: 0, nextAt: Date.now(), message: "Waiting to upload."});
  } else {
    throw new Error("Unknown request.");
  }

  // A new explicit push supersedes pending versions of the same destination.
  const updated = jobs.filter(item => item === job || item.repository !== job.repository ||
    item.path !== job.path || !["queued", "failed"].includes(item.status));
  const history = updated.filter(item => ["synced", "skipped"].includes(item.status)).slice(-50);
  const retained = updated.filter(item => !["synced", "skipped"].includes(item.status) || history.includes(item));
  await chrome.storage.local.set({jobs: retained});
  await schedule(retained);
  await processNext(retained, job);
  await schedule(retained);
  return {message: job.message};
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  const portalMessage = ["portal-profile", "portal-upload", "portal-status"].includes(message.type);
  if (!portalMessage && !sender.url?.startsWith(chrome.runtime.getURL(""))) return;
  serialize(() => portalMessage ? handlePortal(message, sender) : handle(message))
    .then(respond, error => respond({error: error.message}));
  return true;
});

chrome.alarms.onAlarm.addListener(event => {
  if (event.name !== alarm) return;
  void serialize(async () => {
    const jobs = await readJobs();
    try {
      await processNext(jobs);
    } finally {
      await schedule(jobs);
    }
  });
});

for (const event of [chrome.runtime.onStartup, chrome.runtime.onInstalled]) {
  event.addListener(() => void serialize(async () => {
    await schedule(await readJobs());
    await updatePortalScript(await readPortal());
  }));
}
