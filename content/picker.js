// Runs in the selected tab's isolated world through chrome.scripting.
export function pickElement(label, expectedOrigin) {
  if (location.origin !== expectedOrigin) return null;

  function selectorFor(element) {
    const segments = [];
    for (let node = element; node; node = node.parentElement) {
      if (node.id) {
        const id = `#${CSS.escape(node.id)}`;
        if (document.querySelectorAll(id).length === 1) {
          return [id, ...segments].join(" > ");
        }
      }
      const tag = CSS.escape(node.localName);
      for (const className of node.classList) {
        const selector = `${tag}.${CSS.escape(className)}`;
        if (document.querySelectorAll(selector).length === 1) {
          return [selector, ...segments].join(" > ");
        }
      }
      const siblings = node.parentElement?.children ?? [node];
      const peers = [...siblings].filter(sibling => sibling.localName === node.localName);
      const segment = peers.length > 1 ? `${tag}:nth-of-type(${peers.indexOf(node) + 1})` : tag;
      segments.unshift(segment);
    }
    return segments.join(" > ");
  }

  function targetFor(node) {
    if (!(node instanceof Element)) return null;
    if (label === "Submit button") return node.closest("button, input, [role=button]") ?? node;
    if (label === "Language control") return node.closest("select, [role=combobox]") ?? node;
    if (label === "Code editor") return node.closest("textarea, pre, [contenteditable]") ?? node;
    if (label === "Problem title") return node.closest("h1, h2, h3, [role=heading]") ?? node;
    return node;
  }

  return new Promise(resolve => {
    const overlay = document.createElement("div");
    const shadow = overlay.attachShadow({mode: "closed"});
    const banner = document.createElement("div");
    const outline = document.createElement("div");
    Object.assign(overlay.style, {
      position: "fixed", inset: 0, zIndex: 2147483647, pointerEvents: "none"
    });
    Object.assign(banner.style, {
      position: "absolute", top: "12px", left: "12px", padding: "10px 14px",
      background: "#173d2d", color: "#fff", borderRadius: "6px",
      font: "600 14px system-ui", boxShadow: "0 2px 12px #0004"
    });
    Object.assign(outline.style, {
      position: "absolute", border: "2px solid #169b69", background: "#169b6920",
      boxSizing: "border-box", visibility: "hidden"
    });
    banner.textContent = `Portal to GitHub · Pick ${label.toLowerCase()} · Esc to cancel`;
    shadow.append(outline, banner);
    document.documentElement.append(overlay);

    const subscriptions = new AbortController();
    const options = {capture: true, signal: subscriptions.signal};
    let timer;
    function finish(value) {
      clearTimeout(timer);
      subscriptions.abort();
      overlay.remove();
      resolve(value);
    }

    window.addEventListener("pointermove", event => {
      const target = targetFor(event.target);
      if (!target) return;
      const {left, top, width, height} = target.getBoundingClientRect();
      Object.assign(outline.style, {
        left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
        visibility: "visible"
      });
    }, options);

    function suppress(event) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }

    window.addEventListener("pointerdown", suppress, options);
    window.addEventListener("pointerup", suppress, options);
    window.addEventListener("click", event => {
      if (!event.isTrusted) return;
      const target = targetFor(event.target);
      if (!target) return;
      suppress(event);
      finish(selectorFor(target));
    }, options);
    window.addEventListener("keydown", event => {
      if (event.key !== "Escape") return;
      suppress(event);
      finish(null);
    }, options);
    window.addEventListener("pagehide", () => finish(null), options);
    timer = setTimeout(() => finish(null), 90000);
  });
}
