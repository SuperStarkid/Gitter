(async () => {
  // The popup can inject this script into an already open portal tab.
  if (globalThis.portalToGitHubDetector) return;
  globalThis.portalToGitHubDetector = true;

  const profile = (await chrome.runtime.sendMessage({type: "portal-profile"}))?.profile;
  if (!profile) {
    globalThis.portalToGitHubDetector = false;
    return;
  }

  function read(selector, root = document) {
    const matches = root.querySelectorAll(selector);
    return matches.length === 1 ? matches[0] : null;
  }

  function text(node) {
    if (!node) return "";
    return node.value ?? node.innerText ?? node.textContent ?? "";
  }

  function snapshot() {
    const editor = read(profile.codeSelector);
    // A virtualized editor typically exposes only its visible lines in the DOM.
    const source = editor?.closest(".monaco-editor, .CodeMirror, .cm-editor, .ace_editor")
      ? null : editor;
    const languageControl = read(profile.languageSelector);
    return {
      title: text(read(profile.titleSelector)).trim(),
      code: text(source),
      language: languageControl?.selectedOptions?.[0]?.textContent?.trim() || text(languageControl).trim()
    };
  }

  function verdict() {
    const node = read(profile.successSelector);
    const value = text(node).trim().replace(/\s+/g, " ");
    return {node, value};
  }

  function tell(message) {
    void chrome.runtime.sendMessage({type: "portal-status", revision: profile.revision, message})
      .catch(() => {});
  }

  let active = null;
  let blocked = false;
  document.addEventListener("click", event => {
    if (!event.isTrusted || !(event.target instanceof Element) ||
        event.target.closest(profile.submitSelector) !== read(profile.submitSelector) ||
        !read(profile.submitSelector)) return;

    if (active || blocked) {
      active = null;
      blocked = true;
      tell("Overlapping submissions detected. Reload the problem page to resume automatic capture.");
      return;
    }

    const solution = snapshot();
    if (!solution.title || !solution.code.trim() || !solution.language) {
      blocked = true;
      tell("Could not capture the full submission. Check the portal selectors or use manual push.");
      return;
    }
    active = {solution, before: verdict(), href: location.href, expiresAt: Date.now() + 120000};
  }, {capture: true});

  new MutationObserver(() => {
    if (!active) return;
    if (active.href !== location.href || Date.now() > active.expiresAt) {
      active = null;
      blocked = true;
      tell("Could not match the result to the submission. Reload the problem page or use manual push.");
      return;
    }
    const result = verdict();
    if (active.before.node === result.node && active.before.value === result.value) return;
    active.before = result;
    if (!result.node || !result.value) return;

    const value = result.value.toLowerCase();
    if (profile.pendingText.some(label => value === label)) return;
    const {solution} = active;
    active = null;
    if (value !== profile.successText) {
      tell(`Judge reported “${result.value.slice(0, 100)}”.`);
      return;
    }
    void chrome.runtime.sendMessage({type: "portal-upload", revision: profile.revision, ...solution})
      .then(response => { if (response?.error) tell(response.error); })
      .catch(() => {});
  }).observe(document, {subtree: true, childList: true, characterData: true, attributes: true});

  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (message.type !== "portal-preview" || sender.id !== chrome.runtime.id) return;
    respond({...snapshot(), verdict: verdict().value, submitFound: Boolean(read(profile.submitSelector))});
  });
})().catch(() => {
  globalThis.portalToGitHubDetector = false;
});
