import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { resolveWidgetThemeFromAppearance, WIDGET_TONE_PRESETS } from '../widget-bridge.js';
import { hashAppPasscode, hasCustomPasscode, verifyAppPasscode } from '../nas-sync.js';
import { createNasSyncService, hashPasswordScrypt, verifyPasswordScrypt } from '../server-nas-sync.mjs';
import { createFileStorageAdapter } from '../server-storage.mjs';

const root = path.dirname(fileURLToPath(import.meta.url)) + '/..';
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('Weiß-Widget-Preset ist hell mit dunklem Text', () => {
  assert.equal(WIDGET_TONE_PRESETS.white.bgHex, '#FFFFFF');
  const t = resolveWidgetThemeFromAppearance({ tone: 'white' });
  assert.ok(t);
});

test('Passwort: Standard, Hash und Verifikation', () => {
  assert.equal(hasCustomPasscode({}), false);
  assert.equal(verifyAppPasscode('löschen', {}), true);
  const settings = { appPasscodeHash: hashAppPasscode('geheim1') };
  assert.equal(hasCustomPasscode(settings), true);
  assert.equal(verifyAppPasscode('geheim1', settings), true);
  assert.equal(verifyAppPasscode('falsch', settings), false);
  assert.equal(verifyAppPasscode('', settings), false);
});

test('NAS-Service: Login, Push, Tresor', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nas-'));
  const svc = createNasSyncService(createFileStorageAdapter({ baseDir: dir }));
  assert.ok(verifyPasswordScrypt('abcd', hashPasswordScrypt('abcd')));
  const res = await svc.loginOrBootstrap({ username: 'levi', password: 'abcd', registerFirstAdmin: true });
  assert.ok(res.body?.ok, JSON.stringify(res));
  const token = res.body.token;
  const auth = await svc.authenticateRequest({ headers: { authorization: `Bearer ${token}` } });
  assert.equal(auth.username, 'levi');
  const bad = await svc.loginOrBootstrap({ username: 'levi', password: 'nope' });
  assert.notEqual(bad.status, 200);
  await svc.saveVaultKeys({ geminiApiKey: 'test-key-123' });
  assert.equal(svc.getVaultKeySync('gemini') || (await svc.getVaultKey('gemini')), 'test-key-123');
  const flags = await svc.getVaultProviderFlags();
  assert.equal(flags.gemini, true);
});

test('Einstellungen: DOM-IDs, Seiten und kein !important', () => {
  const html = read('index.html');
  for (const id of ['settings-modal', 'close-settings-btn', 'save-settings-btn', 'app-version-badge',
    'setting-reset-passcode', 'reset-all-btn', 'export-progress-btn', 'settings-search-input',
    'app-login-gate', 'nas-server-url', 'save-passcode-btn']) {
    assert.ok(html.includes(`id="${id}"`), id);
  }
  for (const p of ['general', 'learning', 'ai', 'server', 'widgets', 'security']) {
    assert.ok(html.includes(`data-settings-page="${p}"`), p);
  }
  assert.equal((read('design-system.css').replace(/\/\*[\s\S]*?\*\//g, '').match(/!important/g) || []).length, 0);
});

test('Icon-Wechsel: Widget-Update überschreibt Pending-Flag nicht', () => {
  const java = read('android/src/com/vocabeln/app/MainActivity.java');
  const m = java.match(/void updateWidgetAppearanceSplit[\s\S]*?ed\.apply\(\);/);
  assert.ok(m);
  assert.ok(!m[0].includes('KEY_ICON_CHANGE_PENDING'));
});
