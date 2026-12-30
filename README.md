# Fireteam

A BB sidebar for people who run many threads: one list that shows what is waiting on you, your project folders, and your sessions by day, plus a team of specialists you can start a thread with.

Requires BB 0.52 or newer.

## Install

```sh
bb plugin install fireteam
```

Then choose **Fireteam** under Settings → Appearance → Thread list. Choose another list there to switch back.

## The thread list

- **Waiting on You** holds threads that cannot continue until you act: a pending BB question or approval, or a thread whose agent called `fireteam_blocked` with the action it needs. Sending a message clears the reminder. Click × to clear one without replying.
- **Pins** and **project folders** come next. Folders are BB thread sections, so they work across workspaces. Use the folder icon on a row to file a thread, the + beside a folder to start a thread in it, and the main + to add a folder.
- **Days** list every session under the local day of the last message you sent. Reading, renaming, drafts and agent replies do not move a session.
- Each row shows the model family the thread last used. Hover for the model ID.
- **Find a session** filters the list. The eye beside it hides titles while you share your screen. Numbers replace session and folder names until you switch it off. This covers Fireteam's list and footer only. Open conversations, BB search and notifications can still show names.

## Specialists

A specialist is a named identity with a role, instructions and memory. Start a thread with one from **New thread with…** or the + beside a folder. The thread gets the specialist's instructions and can read and write its memory. Threads started or continued from it stay with the same specialist.

A new install starts with one specialist, the **Team Leader**. It knows how Fireteam works and its job is to create the rest of your team with you. Open the gear beside New thread with… to create, edit, hide or delete specialists yourself. Each one has:

- **Instructions**, up to 12,000 characters, loaded into every thread it starts.
- **Memory**, up to 16,000 characters, which the specialist can add to itself.
- **Settings**, a JSON object for structured preferences.
- **Projects** it is a member of. A project can have one owner, and new threads in that project start under the owner by default.
- Four long-term **Notes** pages: Current, Decisions, Lessons and References.

Agents reach specialists with two tools, `bot_read_state` and `bot_update_state`, and two commands:

```sh
bb fireteam list
bb fireteam message <specialist-id-or-exact-name> "<message>" [--thread <thread-id>]
```

Messages are asynchronous and are marked as coordination between agents, never as your approval. Type @ in a composer to mention a specialist. A mention shares only its name, role and ID.

## Folder notes

Each folder keeps one short handoff note per thread. A new thread in the folder sees the six most recent notes. Agents save one with the `fireteam_note` tool, or with `bb fireteam save <folder-id> <note>`. `bb fireteam read` shows the current notes. Nothing runs in the background and no model is called to write them.

## Groups

With two or more groups saved, the list splits into top-level groups, each with its own Waiting on You, pins, folders and days. A group owns BB projects. The group that lists no projects takes every project no other group claims. A closed group shows only counts.

Read the groups with `bb plugin rpc call fireteam groups_get`. Replace them with `groups_set` and `{"groups":[{"id","name","projectIds","defaultProjectId"}]}`. File a folder under a group with `folder_group_set` and `{"sectionId","groupId"}`.

## Footer

Above BB's own footer buttons, Fireteam shows how many threads are working or waiting, and the latest result of your enabled BB automations. Click either to see the list.

## Privacy

Everything is stored in BB on your machine. Fireteam calls no external service and starts no model run on its own.

## Develop

```sh
npm ci --ignore-scripts
npm test
bb plugin install . --yes
```

`tools/import-bots-sidebar.mjs` imports specialists from a Bots Sidebar database, once, into an install that has none.

## License

MIT
