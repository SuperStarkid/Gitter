export const defaults = {enabled: false, repository: "", token: ""};

export async function readSettings() {
  return (await chrome.storage.local.get({settings: defaults})).settings;
}

export async function readJobs() {
  return (await chrome.storage.local.get({jobs: []})).jobs;
}

export async function send(message) {
  const result = await chrome.runtime.sendMessage(message);
  if (result.error) throw new Error(result.error);
  return result;
}
