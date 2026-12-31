import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickNativeFile, pickerCommand } from '../src/native-picker.js';

test('pickerCommand builds a native dialog command per platform without shell interpolation', () => {
  const win = pickerCommand('win32', { title: 'Pick "map"', initialDir: 'D:\\Work\\maps' });
  assert.equal(win.command, 'powershell.exe');
  assert.ok(win.args.includes('-STA'));
  const script = win.args.at(-1);
  assert.match(script, /System\.Windows\.Forms\.OpenFileDialog/);
  assert.match(script, /TopMost = \$true/);
  assert.match(script, /\$env:MINDMAP_PICK_TITLE/);
  assert.equal(script.includes('D:\\Work\\maps'), false, 'the start folder travels through the environment');
  assert.equal(win.env.MINDMAP_PICK_TITLE, 'Pick "map"');
  assert.equal(win.env.MINDMAP_PICK_INITIAL_DIR, 'D:\\Work\\maps');
  assert.match(win.env.MINDMAP_PICK_FILTER, /\*\.mindmap\.json/);

  const winFolder = pickerCommand('win32', { title: 'Pick a folder', mode: 'directory' });
  const folderScript = winFolder.args.at(-1);
  assert.match(folderScript, /System\.Windows\.Forms\.FolderBrowserDialog/);
  assert.match(folderScript, /ShowDialog\(\$owner\)/);

  const mac = pickerCommand('darwin', { title: 'Pick "map"' });
  assert.equal(mac.command, 'osascript');
  assert.match(mac.args.join(' '), /choose file with prompt "Pick \\"map\\""/);
  assert.match(mac.args.join(' '), /public\.json/);
  const macFolder = pickerCommand('darwin', { title: 'Pick folder', mode: 'directory' });
  assert.match(macFolder.args.join(' '), /choose folder with prompt/);

  const linux = pickerCommand('linux', { title: 'Pick map', initialDir: '/work/maps/' });
  assert.equal(linux.command, 'zenity');
  assert.ok(linux.args.includes('--file-selection'));
  assert.ok(linux.args.includes('--filename=/work/maps/'));
  assert.equal(linux.fallback.command, 'kdialog');
  const linuxFolder = pickerCommand('linux', { title: 'Pick folder', mode: 'directory' });
  assert.ok(linuxFolder.args.includes('--directory'));
  assert.ok(linuxFolder.fallback.args.includes('--getexistingdirectory'));
});

function fakeExec(responses) {
  const calls = [];
  const run = (command, args, options, callback) => {
    calls.push({ command, args, options });
    const next = responses.shift();
    if (next.error) {
      const error = new Error(next.error);
      error.code = next.code;
      callback(error, '', next.stderr ?? '');
    } else {
      callback(null, next.stdout ?? '', '');
    }
  };
  return { run, calls };
}

test('pickNativeFile returns the chosen path, null on cancel, and maps failures', async () => {
  const selected = await pickNativeFile({ title: 'Pick map' }, {
    platform: 'win32',
    execFile: fakeExec([{ stdout: 'C:\\maps\\计划.mindmap.json\r\n' }]).run,
  });
  assert.equal(selected, 'C:\\maps\\计划.mindmap.json');

  const cancelled = await pickNativeFile({}, { platform: 'win32', execFile: fakeExec([{ stdout: '' }]).run });
  assert.equal(cancelled, null);

  const folder = await pickNativeFile({ mode: 'directory' }, {
    platform: 'linux',
    execFile: fakeExec([{ stdout: '/work/maps\n' }]).run,
  });
  assert.equal(folder, '/work/maps');

  const macCancelled = await pickNativeFile({}, {
    platform: 'darwin',
    execFile: fakeExec([{ error: 'osascript failed', code: 1, stderr: 'execution error: User canceled. (-128)' }]).run,
  });
  assert.equal(macCancelled, null);

  await assert.rejects(
    pickNativeFile({}, { platform: 'win32', execFile: fakeExec([{ error: 'spawn failed', code: 'ENOENT' }]).run }),
    error => error.code === 'picker-unavailable',
  );

  await assert.rejects(
    pickNativeFile({}, { platform: 'linux', execFile: fakeExec([{ error: 'zenity failed', code: 'ENOENT' }, { error: 'no display', code: 1, stderr: 'Gtk-WARNING' }]).run }),
    error => error.code === 'picker-failed',
  );
});
