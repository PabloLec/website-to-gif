import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { after, before, beforeEach, test } from "node:test";

import { publish } from "../src/publish.js";

/** Small copy of the Git endpoints of the GitHub API, for a single repository. */
const objects = new Map();
const refs = new Map();
let commits;
let server;
let env;

const store = (type, value) => {
  const sha = createHash("sha1").update(type + JSON.stringify(value)).digest("hex");
  objects.set(sha, value);
  return sha;
};

const routes = {
  "GET ": () => ({ default_branch: "main" }),
  "GET /git/ref": (path) => refs.has(path) && { object: { sha: refs.get(path) } },
  "GET /git/commits": (sha) => ({ sha, ...objects.get(sha) }),
  "POST /git/blobs": (_, { content }) => ({ sha: store("blob", content) }),
  "POST /git/trees": (_, { base_tree: base, tree }) => {
    const files = { ...objects.get(base), ...Object.fromEntries(tree.map(({ path, sha }) => [path, sha])) };
    return { sha: store("tree", files) };
  },
  "POST /git/commits": (_, { message, tree, parents }) => ({ sha: store("commit", { message, tree: { sha: tree }, parents, id: ++commits }) }),
  "POST /git/refs": (_, { ref, sha }) => refs.set(ref.replace("refs/", ""), sha) && {},
  "PATCH /git/refs": (path, { sha, force }) => force && refs.set(path, sha) && {},
};

before(async () => {
  server = createServer(async (request, response) => {
    const body = Buffer.concat(await request.toArray()).toString();
    const [, action, rest = ""] = /^\/repos\/me\/site(\/git\/\w+)?\/?(.*)$/.exec(decodeURIComponent(request.url));
    const answer = (status, data) => response.writeHead(status).end(JSON.stringify(data));
    if (request.headers.authorization !== "Bearer secret" && request.method !== "GET") {
      return answer(403, { message: "Resource not accessible by integration" });
    }
    const result = routes[`${request.method} ${action ?? ""}`](rest, body && JSON.parse(body));
    return result ? answer(200, result) : answer(404, { message: "Not Found" });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  env = {
    GITHUB_API_URL: `http://127.0.0.1:${server.address().port}`,
    GITHUB_REPOSITORY: "me/site",
    GITHUB_SERVER_URL: "https://github.com",
  };
});
after(() => server.close());
beforeEach(() => {
  objects.clear();
  refs.clear();
  commits = 0;
});

const send = (output, content, options) => {
  return publish({ file: Buffer.from(content), output, branch: "demo/gifs", token: "secret", ...options }, env);
};
const published = () => objects.get(refs.get("heads/demo/gifs"));
const files = () => Object.fromEntries(Object.entries(objects.get(published().tree.sha))
  .map(([path, sha]) => [path, Buffer.from(objects.get(sha), "base64").toString()]));

test("files are published in a single commit", async () => {
  assert.equal(await send("docs/light mode.gif", "1"), "https://github.com/me/site/raw/demo/gifs/docs/light%20mode.gif");
  await send("docs/dark.gif", "2");
  await send("docs/light mode.gif", "3");
  assert.deepEqual(files(), { "docs/light mode.gif": "3", "docs/dark.gif": "2" });
  assert.deepEqual(published().parents, []);
});

test("nothing happens if the file did not change", async () => {
  await send("demo.gif", "1");
  await send("demo.gif", "1");
  assert.equal(commits, 1);
});

test("branches with other content are never replaced", async () => {
  await assert.rejects(send("demo.gif", "1", { branch: "main" }), /must not be the default branch/);

  const sha = store("commit", { tree: { sha: "0" }, parents: [{ sha: "1" }] });
  refs.set("heads/demo/gifs", sha);
  await assert.rejects(send("demo.gif", "1"), /already has a history/);
  assert.equal(refs.get("heads/demo/gifs"), sha);
});

test("a missing permission is explained", async () => {
  await assert.rejects(send("demo.gif", "1", { token: "wrong" }), /not accessible by integration\. The job needs the "contents: write"/);
});
