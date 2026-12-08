# Quick Create

Create files and folders in the VS Code Explorer with **one prompt**. Missing parent
folders are created for you.

Select a folder in the Explorer, run **Quick Create**, and type:

| You type | Result |
|---|---|
| `user.model.js` | file in the selected folder |
| `user/user.routes.js` | folder `user` **and** the file inside it |
| `user/` | folder only (a trailing `/` means folder) |
| `./index.js` | file in the **project root**, whatever is selected |
| `../server.js` | one level up from the selected folder |

A live preview ("Will create -> File: ...") shows what will be created while you type.
Existing files are never overwritten, they are just opened.

## Full path command

**Quick Create: New From Full Path** always reads the path from the project root, no matter
what is selected: `backend/routes/user.routes.js`.

## Shortcuts

| Command | Default shortcut |
|---|---|
| New File or Folder | `Ctrl+Alt+N` (Mac: `Cmd+Alt+N`) |
| New From Full Path | `Ctrl+Alt+Shift+N` (Mac: `Cmd+Alt+Shift+N`) |

Both are also in the Explorer right-click menu and the Command Palette.

**Single-key mode (optional):** turn on the setting `quickCreate.singleKeyShortcuts` to use
`F` (new file/folder) and `R` (full path) directly in the Explorer. It is off by default
because it replaces the Explorer's type-to-search for those two letters.

**Use your own keys:** run **Quick Create: Change Keyboard Shortcuts** from the Command
Palette and set any keys you like.

## Notes

- To find the selected folder when you use a keyboard shortcut, the extension briefly copies
  the selected item's path to the clipboard and then restores your previous clipboard
  content. The right-click menu does not need this.
- Paths outside the open project are refused.

## License

MIT
