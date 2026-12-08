import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

const source = readFileSync(new URL("../content/picker.js", import.meta.url), "utf8")
  .replace("export function", "function");

function page(origin = "https://college.example") {
  class Element {
    style = {};
    classList = [];
    constructor(localName, id) { Object.assign(this, {localName, id}); }
    closest() { return this.button; }
    remove() { this.removed = true; }
    attachShadow() { return {append() {}}; }
    append(child) { this.overlay = child; }
  }

  const events = {};
  const root = new Element("html");
  const button = new Element("button", "grade:submit");
  const icon = new Element("span");
  icon.button = button;
  const context = {
    location: {origin}, Element, AbortController, setTimeout, clearTimeout,
    CSS: {escape: value => value.replace(":", "\\:")},
    document: {
      documentElement: root, createElement: name => new Element(name),
      querySelectorAll: selector => selector === "#grade\\:submit" ? [button] : []
    },
    window: {
      addEventListener: (name, callback, {signal}) => {
        events[name] = callback;
        signal.addEventListener("abort", () => { delete events[name]; });
      }
    }
  };

  return {
    root, events, icon,
    pick: () => runInNewContext(`${source}\npickElement("Submit button", "https://college.example");`, context)
  };
}

test("picking a submit icon captures the button and suppresses the click", async () => {
  const {pick, events, root, icon} = page();
  const result = pick();
  let prevented = false;
  let stopped = false;
  events.click({
    target: icon, isTrusted: true,
    preventDefault() { prevented = true; },
    stopImmediatePropagation() { stopped = true; }
  });
  assert.equal(await result, "#grade\\:submit");
  assert.ok(prevented && stopped && root.overlay.removed);
  assert.deepEqual(Object.keys(events), []);
});

test("Escape cancels the selection and removes the overlay", async () => {
  const {pick, events, root} = page();
  const result = pick();
  events.keydown({key: "Escape", preventDefault() {}, stopImmediatePropagation() {}});
  assert.equal(await result, null);
  assert.ok(root.overlay.removed);
});

test("does not activate on another origin", async () => {
  const {pick, root} = page("https://another.example");
  assert.equal(await pick(), null);
  assert.equal(root.overlay, undefined);
});
