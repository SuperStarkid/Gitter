import {encodeCode} from "./utils.js";

export class GitHubError extends Error {
  constructor(message, {retry = false} = {}) {
    super(message);
    this.retry = retry;
  }
}

export async function commitSolution({repository, token}, {path, code}, request = fetch) {
  const repoUrl = `https://api.github.com/repos/${repository}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };

  async function call(url, {method = "GET", body, allowMissing = false} = {}) {
    let response;
    try {
      response = await request(url, {
        method, headers: {...headers, "Content-Type": "application/json"},
        body: body && JSON.stringify(body), redirect: "error",
        signal: AbortSignal.timeout(15000)
      });
    } catch {
      throw new GitHubError("GitHub is unreachable. The upload will retry.", {retry: true});
    }
    if (allowMissing && response.status === 404) return null;
    if (response.status === 401) throw new GitHubError("GitHub rejected the token. Enter a new token in Settings, then retry.");
    if (response.status === 429 || response.status === 409 || response.status >= 500 ||
        (response.status === 403 && (response.headers.has("retry-after") ||
          response.headers.get("x-ratelimit-remaining") === "0"))) {
      throw new GitHubError(`GitHub returned HTTP ${response.status}. The upload will retry.`, {retry: true});
    }
    if (!response.ok) {
      throw new GitHubError(`GitHub returned HTTP ${response.status}. Check repository access, Contents permissions, and branch rules.`);
    }
    return response.json();
  }

  const repo = await call(repoUrl);
  if (!repo.private) throw new GitHubError("Choose a private GitHub repository in Settings.");
  const url = `${repoUrl}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const ref = encodeURIComponent(repo.default_branch);
  const current = await call(`${url}?ref=${ref}`, {allowMissing: true});
  const content = encodeCode(code);
  if (current?.encoding === "base64" && current.content.replace(/\s/g, "") === content) {
    return {status: "skipped", message: "The repository already contains this code."};
  }
  if (current && (current.type !== "file" || current.encoding !== "base64")) {
    throw new GitHubError("The destination is not a readable file under 1 MB.");
  }

  const result = await call(url, {method: "PUT", body: {
    message: `${current ? "Update" : "Add"} solution: ${path}`,
    content,
    branch: repo.default_branch,
    ...(current && {sha: current.sha})
  }});
  return {status: "synced", message: "Solution committed.", url: result.commit.html_url};
}
