/**
 * Store the file on a dedicated branch holding a single commit, replaced each time:
 * older versions of the file never pile up in the repository.
 * Other files of the branch are kept. Returns the URL of the file.
 */
export async function publish({ file, output, branch, token }, env = process.env) {
  const { GITHUB_API_URL: api, GITHUB_REPOSITORY: repository, GITHUB_SERVER_URL: server } = env;

  async function request(method, path, body) {
    const response = await fetch(`${api}/repos/${repository}${path}`, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
      },
      body: body && JSON.stringify(body),
    });
    if (response.ok) return response.json();
    if (response.status === 404 && method === "GET") return null;
    const { message } = await response.json().catch(() => ({}));
    const hint = [401, 403, 404].includes(response.status) ? '. The job needs the "contents: write" permission' : "";
    throw new Error(`Cannot publish to the "${branch}" branch: ${message ?? `HTTP status ${response.status}`}${hint}`);
  }

  const encode = (path) => path.split("/").map(encodeURIComponent).join("/");
  const reference = `heads/${encode(branch)}`;

  // Never replace a branch that holds anything else than published files.
  const details = await request("GET", "");
  if (!details) throw new Error(`Cannot publish to the "${branch}" branch: ${repository} not found`);
  if (branch === details.default_branch) throw new Error(`"branch" must not be the default branch, "${branch}"`);
  const existing = await request("GET", `/git/ref/${reference}`);
  const parent = existing && (await request("GET", `/git/commits/${existing.object.sha}`));
  if (parent?.parents.length > 0) {
    throw new Error(`The "${branch}" branch already has a history, which publishing would erase. Choose another "branch"`);
  }

  const blob = await request("POST", "/git/blobs", { content: file.toString("base64"), encoding: "base64" });
  const tree = await request("POST", "/git/trees", {
    ...(parent && { base_tree: parent.tree.sha }),
    tree: [{ path: output, mode: "100644", type: "blob", sha: blob.sha }],
  });
  if (tree.sha !== parent?.tree.sha) {
    const commit = await request("POST", "/git/commits", { message: `Update ${output}`, tree: tree.sha, parents: [] });
    if (existing) await request("PATCH", `/git/refs/${reference}`, { sha: commit.sha, force: true });
    else await request("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha: commit.sha });
  }
  return `${server}/${repository}/raw/${encode(branch)}/${encode(output)}`;
}
