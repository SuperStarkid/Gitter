import assert from "node:assert/strict";
import test from "node:test";
import {commitSolution} from "../lib/github.js";
import {encodeCode, solutionPath} from "../lib/utils.js";

const settings = {repository: "student/solutions", token: "mock"};
const job = {path: solutionPath("Two Sum", "Python"), code: "# π\nprint(1)\n"};

function mock(...responses) {
  const calls = [];
  return {
    calls,
    request: async (url, options) => {
      calls.push({url, ...options});
      assert.ok(responses.length, "Unexpected GitHub request");
      const [status, body] = responses.shift();
      return Response.json(body, {status});
    }
  };
}

test("creates the sample solution with UTF-8 encoding", async () => {
  const {request, calls} = mock([200, {private: true, default_branch: "main"}],
    [404, {}], [201, {commit: {html_url: "https://github.com/student/solutions/commit/sample"}}]);
  const result = await commitSolution(settings, job, request);
  assert.equal(result.status, "synced");
  assert.match(calls[2].url, /\/contents\/Python\/two-sum.py$/);
  assert.deepEqual(JSON.parse(calls[2].body), {
    message: "Add solution: Python/two-sum.py",
    content: Buffer.from(job.code).toString("base64"), branch: "main"
  });
});

test("skips identical files without a write", async () => {
  const {request, calls} = mock([200, {private: true, default_branch: "main"}],
    [200, {encoding: "base64", content: encodeCode(job.code) + "\n"}]);
  assert.equal((await commitSolution(settings, job, request)).status, "skipped");
  assert.equal(calls.length, 2);
});

test("uses the current SHA when updating a solution", async () => {
  const {request, calls} = mock([200, {private: true, default_branch: "main"}],
    [200, {type: "file", encoding: "base64", content: "YQ==", sha: "old"}],
    [200, {commit: {html_url: "https://github.com/student/solutions/commit/update"}}]);
  await commitSolution(settings, job, request);
  assert.equal(JSON.parse(calls[2].body).sha, "old");
});

test("classifies network and GitHub outages as retryable", async () => {
  await assert.rejects(commitSolution(settings, job, async () => { throw new TypeError(); }), {retry: true});
  await assert.rejects(commitSolution(settings, job, mock([503, {}]).request), {retry: true});
});

test("requires a new token after authentication failure", async () => {
  await assert.rejects(commitSolution(settings, job, mock([401, {}]).request), /Enter a new token/);
});

test("rejects a public repository before reading or writing code", async () => {
  const {request, calls} = mock([200, {private: false}]);
  await assert.rejects(commitSolution(settings, job, request), /private GitHub repository/);
  assert.equal(calls.length, 1);
});
