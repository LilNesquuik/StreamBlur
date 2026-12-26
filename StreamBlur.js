// @description Hides your DMs behind spoilers while you stream; click a message to reveal it
// @version 1.0.0
// @author LilNesquuik
// @permissions gateway discord
// SPDX-License-Identifier: GPL-3.0-or-later

const PER_CHANNEL = 100;
const CHANNELS = 30;
const IS_SPOILER = 1 << 3;

let streaming = false;
/** channel id -> (message id -> message as Discord sent it) */
const recent = new Map();
/** ids whose text the client holds inside a spoiler added here */
const wrapped = new Set();

const clone = value => JSON.parse(JSON.stringify(value));
const isWrapped = text => text.length >= 4 && text.startsWith("||") && text.endsWith("||");

function hide(message) {
    let hidText = false;
    if (message.content?.trim() && !isWrapped(message.content)) {
        message.content = `||${message.content}||`;
        hidText = true;
    }
    for (const file of message.attachments ?? []) {
        file.flags = (file.flags ?? 0) | IS_SPOILER;
        if (file.filename && !file.filename.startsWith("SPOILER_")) file.filename = `SPOILER_${file.filename}`;
    }
    for (const key of ["embeds", "sticker_items", "stickers"])
        if (message[key]) message[key] = [];
    if (message.referenced_message) hide(message.referenced_message);
    for (const snapshot of message.message_snapshots ?? [])
        if (snapshot.message) hide(snapshot.message);
    return hidText;
}

/** The message as the client should get it now. */
function shown(message) {
    if (!streaming) return message;
    const copy = clone(message);
    if (hide(copy)) wrapped.add(copy.id);
    return copy;
}

function remember(message) {
    const messages = recent.get(message.channel_id) ?? new Map();
    recent.delete(message.channel_id);
    recent.set(message.channel_id, messages);
    if (recent.size > CHANNELS) recent.delete(recent.keys().next().value);

    messages.set(message.id, clone(message));
    if (messages.size > PER_CHANNEL) messages.delete(messages.keys().next().value);
}

function onMessage(message) {
    if (message.guild_id) return;

    const kept = recent.get(message.channel_id)?.get(message.id);
    if (kept) Object.assign(kept, clone(message));
    else if (message.author) remember(message);

    if (streaming) return shown(message);
}

function setStreaming(on) {
    if (streaming === on) return;
    streaming = on;
    wrapped.clear();
    for (const messages of recent.values())
        for (const message of messages.values())
            phoenix.enqueue(phoenix.gateway.messageUpdate, shown(message));
}

async function isPrivate(channelId) {
    const dm = "0".repeat(20);
    try {
        const rows = await phoenix.stores.sql(
            "SELECT CAST(k AS TEXT) AS k FROM channels WHERE k GLOB '*:' || ? LIMIT 1",
            channelId.padStart(20, "0")
        );
        // an unknown channel counts as private: hiding too much is the safe side
        return !rows.length || rows[0].k.startsWith(`${dm}:`);
    } catch (e) {
        phoenix.log.warn("channel lookup failed", e);
        return true;
    }
}

phoenix.hook(phoenix.gateway.messageCreate, { before: onMessage });
phoenix.hook(phoenix.gateway.messageUpdate, { before: onMessage });

phoenix.on(phoenix.gateway.messageDelete, ({ id, channel_id }) => {
    recent.get(channel_id)?.delete(id);
    wrapped.delete(id);
});

for (const [event, on] of [["streamCreate", true], ["streamDelete", false]]) {
    const sig = phoenix.gateway[event];
    if (!sig) {
        phoenix.log.error(`${event} is missing from this Discord build`);
        continue;
    }
    phoenix.on(sig, ({ stream_key }) => {
        const me = phoenix.here().userId;
        if (me && stream_key?.endsWith(`:${me}`)) setStreaming(on);
    });
}

phoenix.discord.onResponse({ method: "GET", pathPrefix: "/channels/", pathSuffix: "/messages" }, async res => {
    const channelId = res.path.match(/^\/channels\/(\d+)\/messages(\?|$)/)?.[1];
    if (!channelId || res.status !== 200 || !await isPrivate(channelId)) return;

    const page = res.json();
    if (!Array.isArray(page)) return;

    // pages are newest first
    for (let i = page.length - 1; i >= 0; i--) remember(page[i]);
    if (streaming) return { body: page.map(shown) };
});

// editing a hidden message must not save the spoiler
phoenix.discord.onRequest({ method: "PATCH", pathPrefix: "/channels/" }, req => {
    const id = req.path.match(/^\/channels\/\d+\/messages\/(\d+)$/)?.[1];
    if (!id || !wrapped.has(id)) return;

    const body = req.json();
    if (typeof body?.content === "string" && isWrapped(body.content))
        return { body: { ...body, content: body.content.slice(2, -2) } };
});

phoenix.onUnload(() => setStreaming(false));
