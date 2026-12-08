const vscode = require('vscode');

const enc = new TextEncoder();

/* ---------- helpers ---------- */

async function exists(uri) {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(uri) {
  try {
    const stat = await vscode.workspace.fs.stat(uri);
    return (stat.type & vscode.FileType.Directory) !== 0;
  } catch {
    return false;
  }
}

/**
 * Figure out which item is selected in the Explorer.
 * - From the right-click menu, VS Code passes the URI directly.
 * - From a keybinding, no URI is passed, so we ask VS Code to copy the
 *   selected item's path to the clipboard, wait for it, read it, then restore
 *   the clipboard. The result is only trusted if that path really exists.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getSelectedUri(arg) {
  if (arg instanceof vscode.Uri) return arg;

  const previous = await vscode.env.clipboard.readText();
  const marker = `__quick_create_${Date.now()}__`;
  try {
    await vscode.env.clipboard.writeText(marker);
    await vscode.commands.executeCommand('copyFilePath');

    // Wait (up to ~1s) for the clipboard to change from our marker.
    let copied = marker;
    for (let i = 0; i < 20; i++) {
      copied = await vscode.env.clipboard.readText();
      if (copied !== marker) break;
      await sleep(50);
    }
    if (copied === marker) return undefined; // copy never happened

    const firstLine = copied.split(/\r?\n/)[0].trim();
    if (!firstLine) return undefined;

    const uri = vscode.Uri.file(firstLine);
    return (await exists(uri)) ? uri : undefined; // ignore junk paths
  } catch {
    return undefined;
  } finally {
    await vscode.env.clipboard.writeText(previous);
  }
}

/** The folder new things should be created in: the selection itself if it's a folder, else its parent. */
async function getTargetFolder(arg) {
  const selected = await getSelectedUri(arg);
  if (selected) {
    if (await isDirectory(selected)) return selected;
    return vscode.Uri.joinPath(selected, '..');
  }
  // Fallback: the project root (never a drive root).
  const root = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!root) {
    vscode.window.showErrorMessage('Quick Create: open a folder first.');
  }
  return root;
}

/** Human-friendly folder label for the dialog, e.g. "my-app/backend/routes". */
function folderLabel(folder) {
  const ws = vscode.workspace.getWorkspaceFolder(folder);
  if (!ws) return folder.fsPath;
  const rel = vscode.workspace.asRelativePath(folder, false);
  return rel === folder.fsPath || rel === '' ? ws.name : `${ws.name}/${rel}`;
}

function getWorkspaceRootFor(uri) {
  const folder = vscode.workspace.getWorkspaceFolder(uri) ?? vscode.workspace.workspaceFolders?.[0];
  return folder?.uri;
}

function splitPath(input) {
  return input
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

async function createFolder(uri) {
  // createDirectory behaves like `mkdir -p`: creates every missing parent.
  await vscode.workspace.fs.createDirectory(uri);
}

async function createFile(uri) {
  await createFolder(vscode.Uri.joinPath(uri, '..'));
  if (!(await exists(uri))) {
    await vscode.workspace.fs.writeFile(uri, enc.encode(''));
  }
  const doc = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(doc);
}

async function revealInExplorer(uri) {
  try {
    await vscode.commands.executeCommand('revealInExplorer', uri);
  } catch {
    /* not critical */
  }
}

/**
 * Turn what the user typed into a target.
 *  - "./x" or "/x"     -> from the project root, whatever is selected
 *  - "../x"            -> relative to the selected folder, going up
 *  - "<project>/x"     -> from the project root
 *  - anything else     -> relative to the selected folder (or the project root when fromRoot is true)
 *  - trailing "/"      -> create a folder; otherwise the last part is a file
 * Returns { target, isFolder } or { error }.
 */
function resolveInput(input, folder, fromRoot = false) {
  const clean = input.replace(/\\/g, '/').trim();
  if (!clean) return { error: 'Type a file name or a path' };

  const root = getWorkspaceRootFor(folder) ?? folder;
  const rootName = root.path.split('/').filter(Boolean).pop();
  const isFolder = clean.endsWith('/');
  let parts = splitPath(clean);
  let base = fromRoot ? root : folder;

  if (clean.startsWith('/') || clean.startsWith('./')) {
    base = root;
  } else if (parts[0] === rootName) {
    base = root;
    parts = parts.slice(1);
  }

  const target = vscode.Uri.joinPath(base, ...parts); // resolves "." and ".."
  const t = target.path.toLowerCase();
  const r = root.path.toLowerCase().replace(/\/$/, '');

  if (t !== r && !t.startsWith(r + '/')) {
    return { error: 'That path is outside your project' };
  }
  if (t === r) {
    return { error: 'That is the project root. Add a name after it' };
  }
  return { target, isFolder };
}

function describe(res, folder) {
  const root = getWorkspaceRootFor(folder) ?? folder;
  const rel = res.target.path.slice(root.path.replace(/\/$/, '').length + 1);
  return `${res.isFolder ? 'Folder' : 'File'}: ${rel}${res.isFolder ? '/' : ''}`;
}

/* ---------- commands ---------- */

async function promptAndCreate({ title, prompt, placeHolder, folder, fromRoot }) {
  const input = await vscode.window.showInputBox({
    title,
    prompt,
    placeHolder,
    validateInput: (v) => {
      if (!v.trim()) return undefined;
      const res = resolveInput(v, folder, fromRoot);
      if (res.error) {
        return { message: res.error, severity: vscode.InputBoxValidationSeverity.Error };
      }
      return { message: 'Will create -> ' + describe(res, folder), severity: vscode.InputBoxValidationSeverity.Info };
    },
  });
  if (!input || !input.trim()) return;

  const res = resolveInput(input, folder, fromRoot);
  if (res.error) {
    vscode.window.showErrorMessage('Quick Create: ' + res.error);
    return;
  }

  try {
    if (res.isFolder) {
      await createFolder(res.target);
    } else if (await isDirectory(res.target)) {
      vscode.window.showInformationMessage('A folder with that name already exists. Add a "/" at the end to target it.');
    } else {
      await createFile(res.target);
    }
    await revealInExplorer(res.target);
  } catch (err) {
    vscode.window.showErrorMessage(`Quick Create failed: ${err.message ?? err}`);
  }
}

/** F: file and/or folder, relative to the selected folder. */
async function quickCreate(arg) {
  const folder = await getTargetFolder(arg);
  if (!folder) return;
  await promptAndCreate({
    title: 'Quick Create',
    prompt: `In: ${folderLabel(folder)}    (./ = project root, ../ = up, end with / = folder only)`,
    placeHolder: 'user.model.js   |   user/user.routes.js   |   user/   |   ./index.js',
    folder,
    fromRoot: false,
  });
}

/** P: full path, always read from the project root, whatever is selected. */
async function quickCreateFromPath(arg) {
  const roots = vscode.workspace.workspaceFolders ?? [];
  let root;
  if (arg instanceof vscode.Uri) {
    root = getWorkspaceRootFor(arg);
  } else if (roots.length > 1) {
    const sel = await getTargetFolder();
    root = sel ? getWorkspaceRootFor(sel) : undefined;
  } else {
    root = roots[0]?.uri;
  }
  if (!root) {
    vscode.window.showErrorMessage('Quick Create: open a folder first.');
    return;
  }
  await promptAndCreate({
    title: 'Create From Full Path',
    prompt: `From the project root (${folderLabel(root)}).  End with "/" for a folder only.`,
    placeHolder: 'backend/routes/user.routes.js   |   database/Models/   |   ./index.js',
    folder: root,
    fromRoot: true,
  });
}

/* ---------- activation ---------- */

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('quickCreate.create', quickCreate),
    vscode.commands.registerCommand('quickCreate.createFromPath', quickCreateFromPath),
    vscode.commands.registerCommand('quickCreate.configureKeys', () =>
      vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', 'quickCreate')
    )
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
