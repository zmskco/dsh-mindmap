/** Host-side native file and folder picker used by the import/open buttons. */

import { execFile } from 'node:child_process';

export class PickerError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'PickerError';
    this.code = code;
  }
}

const DEFAULT_TITLE = 'Select a mind map file';
const FILTER_LABEL = 'Mind map files';

// An invisible, top-most owner keeps the common dialog above the browser
// window; without an owner Windows may open it behind the foreground app.
const WINDOWS_OWNER = [
  '[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)',
  'Add-Type -AssemblyName System.Windows.Forms',
  'Add-Type -AssemblyName System.Drawing',
  '$owner = New-Object System.Windows.Forms.Form',
  '$owner.Text = $env:MINDMAP_PICK_TITLE',
  '$owner.TopMost = $true',
  '$owner.ShowInTaskbar = $false',
  '$owner.Opacity = 0',
  "$owner.StartPosition = 'CenterScreen'",
  '$owner.Size = New-Object System.Drawing.Size(1, 1)',
  '$owner.Show()',
  '$owner.Activate()',
];

const WINDOWS_FILE_SCRIPT = [
  ...WINDOWS_OWNER,
  '$dialog = New-Object System.Windows.Forms.OpenFileDialog',
  '$dialog.Title = $env:MINDMAP_PICK_TITLE',
  '$dialog.Filter = $env:MINDMAP_PICK_FILTER',
  '$dialog.Multiselect = $false',
  '$dialog.CheckFileExists = $true',
  '$dialog.RestoreDirectory = $true',
  '$initial = $env:MINDMAP_PICK_INITIAL_DIR',
  'if ($initial -and (Test-Path -LiteralPath $initial -PathType Container)) { $dialog.InitialDirectory = $initial }',
  '$result = $dialog.ShowDialog($owner)',
  'if ($result -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.FileName) }',
  '$dialog.Dispose()',
  '$owner.Close()',
  '$owner.Dispose()',
].join('\n');

const WINDOWS_DIRECTORY_SCRIPT = [
  ...WINDOWS_OWNER,
  '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
  '$dialog.Description = $env:MINDMAP_PICK_TITLE',
  '$dialog.ShowNewFolderButton = $false',
  '$initial = $env:MINDMAP_PICK_INITIAL_DIR',
  'if ($initial -and (Test-Path -LiteralPath $initial -PathType Container)) { $dialog.SelectedPath = $initial }',
  '$result = $dialog.ShowDialog($owner)',
  'if ($result -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Out.Write($dialog.SelectedPath) }',
  '$dialog.Dispose()',
  '$owner.Close()',
  '$owner.Dispose()',
].join('\n');

function appleScriptText(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/**
 * Describe how to open the platform's native dialog for a file or a folder.
 * The Windows dialog reads its title/filter/start folder from the child
 * environment so user text never becomes part of the script source.
 */
export function pickerCommand(platform, { title = DEFAULT_TITLE, initialDir = null, mode = 'file' } = {}) {
  const directory = mode === 'directory';
  if (platform === 'win32') {
    return {
      command: 'powershell.exe',
      args: ['-NoProfile', '-NonInteractive', '-STA', '-Command', directory ? WINDOWS_DIRECTORY_SCRIPT : WINDOWS_FILE_SCRIPT],
      env: {
        MINDMAP_PICK_TITLE: title,
        MINDMAP_PICK_FILTER: `${FILTER_LABEL} (*.mindmap.json;*.json)|*.mindmap.json;*.json|All files (*.*)|*.*`,
        ...(initialDir ? { MINDMAP_PICK_INITIAL_DIR: initialDir } : {}),
      },
    };
  }
  if (platform === 'darwin') {
    const prompt = appleScriptText(title);
    const expression = directory
      ? `POSIX path of (choose folder with prompt "${prompt}")`
      : `POSIX path of (choose file with prompt "${prompt}" of type {"public.json"})`;
    return { command: 'osascript', args: ['-e', expression], env: {} };
  }
  const zenity = {
    command: 'zenity',
    args: [
      '--file-selection',
      ...(directory ? ['--directory'] : []),
      `--title=${title}`,
      ...(directory ? [] : [`--file-filter=${FILTER_LABEL} | *.mindmap.json *.json`]),
      ...(initialDir ? [`--filename=${initialDir.replace(/[\\/]+$/, '')}/`] : []),
    ],
    env: {},
  };
  return {
    ...zenity,
    fallback: {
      command: 'kdialog',
      args: directory
        ? ['--getexistingdirectory', initialDir || '.', '--title', title]
        : ['--getopenfilename', initialDir || '.', '*.mindmap.json *.json', '--title', title],
      env: {},
    },
  };
}

function runSpec(spec, run) {
  return new Promise((resolve, reject) => {
    run(spec.command, spec.args, {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      env: { ...process.env, ...spec.env },
    }, (error, stdout, stderr) => {
      if (error) reject({ error, stderr: String(stderr ?? '') });
      else resolve(String(stdout ?? ''));
    });
  });
}

function isCancellation(platform, failure) {
  const code = failure.error?.code;
  if (code === 'ENOENT') return false;
  if (platform === 'darwin') return code === 1 || /User canceled|-128/.test(failure.stderr);
  if (platform === 'linux') return code === 1 && !failure.stderr.trim();
  return false;
}

async function runPicker(spec, run, platform) {
  try {
    return { stdout: await runSpec(spec, run) };
  } catch (failure) {
    if (spec.fallback && failure.error?.code === 'ENOENT') {
      try {
        return { stdout: await runSpec(spec.fallback, run) };
      } catch (fallbackFailure) {
        failure = fallbackFailure;
      }
    }
    if (isCancellation(platform, failure)) return { cancelled: true };
    const code = failure.error?.code === 'ENOENT' ? 'picker-unavailable' : 'picker-failed';
    const detail = failure.stderr.trim() || failure.error?.message || 'The system file picker could not open.';
    throw new PickerError(code, detail);
  }
}

/**
 * Open the native file or folder picker on the Host desktop. Resolves to the
 * absolute selected path, or null when the user cancels. Throws PickerError
 * when the dialog cannot be shown.
 */
export async function pickNativeFile(options = {}, internals = {}) {
  const platform = internals.platform ?? process.platform;
  const run = internals.execFile ?? execFile;
  const title = typeof options.title === 'string' && options.title.trim()
    ? options.title.trim().slice(0, 120)
    : DEFAULT_TITLE;
  const initialDir = typeof options.initialDir === 'string' && options.initialDir ? options.initialDir : null;
  const mode = options.mode === 'directory' ? 'directory' : 'file';
  const spec = pickerCommand(platform, { title, initialDir, mode });
  const result = await runPicker(spec, run, platform);
  if (result.cancelled) return null;
  const selected = result.stdout.replace(/[\r\n]+$/, '');
  return selected || null;
}
