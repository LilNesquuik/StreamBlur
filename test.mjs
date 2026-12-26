import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const hooks = {}, listeners = {}, sent = [], intercept = {};
const gateway = Object.fromEntries(
    ["messageCreate", "messageUpdate", "messageDelete", "streamCreate", "streamDelete"].map(n => [n, n])
);
const phoenix = {
    gateway,
    hook: (sig, h) => hooks[sig] = h.before,
    on: (sig, fn) => listeners[sig] = fn,
    enqueue: (_, message) => sent.push(message),
    here: () => ({ userId: "1" }),
    stores: { sql: async () => [] },
    discord: {
        onResponse: (_, fn) => intercept.response = fn,
        onRequest: (_, fn) => intercept.request = fn,
    },
    log: { warn: assert.fail, error: assert.fail },
    onUnload() { },
};
new Function("phoenix", readFileSync(new URL("StreamBlur.js", import.meta.url), "utf8"))(phoenix);

const message = { id: "7", channel_id: "5", author: { id: "2" }, content: "secret", embeds: [{}] };
assert.equal(hooks.messageCreate(structuredClone(message)), undefined);

listeners.streamCreate({ stream_key: "call:5:2" });
assert.equal(sent.length, 0, "someone else's stream");

listeners.streamCreate({ stream_key: "call:5:1" });
assert.equal(sent.at(-1).content, "||secret||");
assert.deepEqual(sent.at(-1).embeds, []);

const edit = intercept.request({ path: "/channels/5/messages/7", json: () => ({ content: "||secret!||" }) });
assert.equal(edit.body.content, "secret!");

const page = [{ id: "8", channel_id: "5", content: "old", attachments: [{ filename: "a.png" }] }];
const res = await intercept.response({ path: "/channels/5/messages?limit=50", status: 200, json: () => structuredClone(page) });
assert.equal(res.body[0].content, "||old||");
assert.equal(res.body[0].attachments[0].filename, "SPOILER_a.png");

sent.length = 0;
listeners.streamDelete({ stream_key: "call:5:1" });
assert.deepEqual(sent.map(m => m.content).sort(), ["old", "secret"]);

console.log("ok");
