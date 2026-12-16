import assert from "node:assert/strict";
import { timingSafeEqual } from "node:crypto";
import worker, { buildMessages, isCovered } from "./index.js";

assert.equal(isCovered([{ score: 0.61 }]), true);
assert.equal(isCovered([{ score: 0.52 }]), false);

const messages = buildMessages("这两份焊接文件有什么区别？", [{
  title: { zh: "文件作用", en: "Document roles" },
  text: { zh: "WPS 是生产指令。", en: "A WPS is a production instruction." },
  scope: { zh: "核对适用标准。", en: "Check the governing standard." },
  source: { page: "BS EN ISO 15609-1:2019", section: "Clause 4" }
}]);
assert.match(messages[0].content, /Answer in Chinese/);
assert.match(messages[0].content, /no Markdown, LaTeX/);
assert.match(messages[1].content, /\[1\]/);
assert.match(messages[1].content, /BS EN ISO 15609-1:2019, Clause 4/);

// Node's Web Crypto omits the Cloudflare timingSafeEqual extension.
crypto.subtle.timingSafeEqual ??= timingSafeEqual;
const secret = "test-password";
const env = { KB_ACCESS_PASSWORD: secret, KB_ATTEMPTS: { limit: async () => ({ success: true }) } };
const hit = (route, options, bindings = env) => worker.fetch(new Request(`https://example.com${route}`, options), bindings);
const login = value => ({ method: "POST", headers: { Authorization: `Bearer ${value}` } });

assert.equal((await hit("/health")).status, 401);
assert.equal((await hit("/search", { method: "POST" })).status, 401);
assert.equal((await hit("/search", login("wrong"))).status, 401);
assert.equal((await hit("/access", login("wrong"))).status, 401);
assert.equal((await hit("/access", login(secret), {})).status, 503);
assert.equal((await hit("/access", login(secret), { ...env, KB_ATTEMPTS: { limit: async () => ({ success: false }) } })).status, 429);
assert.equal((await hit("/search", login(secret))).status, 400); // Authenticated, rejected by query validation.
const granted = await hit("/access", login(secret));
assert.equal(granted.status, 200);
assert.equal(granted.headers.get("Cache-Control"), "no-store");
assert.deepEqual(await granted.json(), { ok: true });
assert.equal((await hit("/admin/reindex", login(secret))).status, 401);

console.log("PASS: authenticated access, fail-closed search, rate limit, admin isolation, and grounded prompt.");
