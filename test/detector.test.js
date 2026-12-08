import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {runInNewContext} from "node:vm";

const detector = readFileSync(new URL("../content/detector.js", import.meta.url), "utf8");

async function tab() {
  class Element {
    constructor(value) { this.value = value; }
    closest(selector) { return selector === "#submit" && this === nodes["#submit"] ? this : null; }
  }
  const nodes = {
    "#title": new Element("Two Sum"), "#code": new Element("submitted code"),
    "#language": new Element("Python 3"), "#submit": new Element("Submit"),
    "#result": new Element("Accepted")
  };
  const messages = [];
  let click;
  let mutate;
  await runInNewContext(detector, {
    Element,
    document: {
      querySelectorAll: selector => [nodes[selector]],
      addEventListener: (_type, callback) => { click = callback; }
    },
    location: {href: "https://lms.bmsce.in/problem"},
    MutationObserver: class {
      constructor(callback) { mutate = callback; }
      observe() {}
    },
    chrome: {runtime: {
      sendMessage: async message => {
        messages.push(message);
        return {profile: {
          titleSelector: "#title", codeSelector: "#code", languageSelector: "#language",
          submitSelector: "#submit", successSelector: "#result", successText: "accepted",
          pendingText: ["judging"], revision: "setup"
        }};
      },
      onMessage: {addListener() {}}
    }}
  });
  return {
    submit: () => click({isTrusted: true, target: nodes["#submit"]}),
    edit: code => { nodes["#code"].value = code; },
    result: value => { nodes["#result"].value = value; mutate(); },
    uploads: () => messages.filter(message => message.type === "portal-upload")
  };
}

test("uploads the submitted snapshot after a fresh acceptance, once", async () => {
  const page = await tab();
  page.submit();
  page.result("Accepted");
  assert.equal(page.uploads().length, 0);
  page.result("Judging");
  page.edit("code edited after submission");
  page.result("Accepted");
  page.result("Accepted");
  assert.equal(page.uploads().length, 1);
  assert.equal(page.uploads()[0].code, "submitted code");
});

test("does not upload when the judged submission fails", async () => {
  const page = await tab();
  page.submit();
  page.result("Wrong Answer");
  page.result("Accepted");
  assert.equal(page.uploads().length, 0);
});

test("does not upload an ambiguous result after overlapping submissions", async () => {
  const page = await tab();
  page.submit();
  page.result("Judging");
  page.submit();
  page.result("Accepted");
  assert.equal(page.uploads().length, 0);
});
