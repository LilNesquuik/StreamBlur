# StreamBlur

A [Sunbird](https://sunbird.tools) plugin. While you stream, your DMs and group DMs are hidden behind spoilers: click a message to reveal it. (The [Vencord](https://vencord.dev) version is on the `vencord` branch.)

## Install

In Settings > Sunbird > Plugins, press **+ URL** and paste:

```
https://raw.githubusercontent.com/LilNesquuik/StreamBlur/main/StreamBlur.js
```

## Behavior

- When your stream starts, the private messages already loaded are hidden. When it ends, they come back.
- Hidden messages have their text and files in spoilers, and their link previews and stickers removed.
- Editing a hidden message saves the text without the spoiler.
- Only what your client shows changes.

## Limits

- A stream already running when the plugin starts is not detected.
- The plugin remembers the last 100 messages of the last 30 conversations. An older hidden message stays hidden until Discord reloads it.

## Test

```sh
node test.mjs
```
