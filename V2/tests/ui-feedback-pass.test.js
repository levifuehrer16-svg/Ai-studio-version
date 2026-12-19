import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PODCAST_STUDIO_STYLES,
  buildPodcastDirectorPrompt,
  buildOfflineCustomPodcastScript,
} from '../podcast-studio.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const V2_DIR = path.resolve(__dirname, '..');
const readV2 = (rel) => fs.readFileSync(path.join(V2_DIR, rel), 'utf8');

test('Sidebar polish: bookmark logo removed, 2-line toggle stationary on left, clean flame SVG & frameless footer/streak', () => {
  const html = readV2('index.html');
  const css = readV2('design-system.css');

  // Bookmark logo removed from top brand buttons
  assert.equal(html.includes('class="brand-logo"'), false, 'Bookmark brand-logo span should be removed');

  // Stationary 2-line toggle button sits BEFORE #brand-btn inside .sidebar-brand-row
  const collapseIdx = html.indexOf('id="sidebar-collapse-btn"');
  const brandIdx = html.indexOf('id="brand-btn"');
  assert.ok(collapseIdx > 0 && brandIdx > collapseIdx, '#sidebar-collapse-btn must precede #brand-btn so it never jumps on collapse');
  assert.match(html, /class="lg-svg sm sidebar-menu-svg"/);
  assert.match(html, /class="menu-line menu-line-top"/);
  assert.match(html, /class="menu-line menu-line-bottom"/);

  // Flameless Index OS Lernserie entry in sidebar (no flame SVG, calm 2-line typography)
  assert.equal(html.includes('sidebar-flame-svg'), false, 'Flame SVG must be removed per Index OS Lernserie design');
  assert.equal(html.includes('M12 2c.5 3.5-2.5 5.5'), false, 'Malformed flame path must be removed');
  assert.match(html, /class="streak-nav-title">Lernserie<\/span>/);
  assert.match(html, /class="streak-nav-sub"/);

  // Sidebar footer contains ONLY Einstellungen below divider; Chat is frameless top-right; Bearbeitungsmodus is in Settings
  const footerStart = html.indexOf('class="sidebar-footer');
  const footerEnd = html.indexOf('</aside>', footerStart);
  const footerSlice = html.slice(footerStart, footerEnd);
  assert.ok(footerSlice.includes('id="settings-btn"'), 'Einstellungen must sit in sidebar-footer');
  assert.equal(footerSlice.includes('id="vocab-focus-btn"'), false, 'Fokus button must not sit in sidebar-footer');
  assert.equal(footerSlice.includes('id="ux-ai-chat-btn"'), false, 'Chat button must not sit in sidebar-footer');
  assert.equal(footerSlice.includes('id="visual-feedback-btn"'), false, 'Bearbeitungsmodus button must not sit in sidebar-footer');

  // Frameless Chat icon sits in top-right of app-main-wrap; Bearbeitungsmodus lives exclusively inside #settings-modal
  assert.match(html, /class="top-right-chat-btn"\s+id="ux-ai-chat-btn"/);
  const settingsModalStart = html.indexOf('id="settings-visual-feedback-group"');
  const settingsModalSlice = html.slice(settingsModalStart, settingsModalStart + 900);
  assert.ok(settingsModalSlice.includes('id="visual-feedback-btn"'), '#visual-feedback-btn must live inside Settings');

  // CSS: white sidebar hover/active (var(--bg-surface)), unboxed #loop-pill, zero bluish --surface-2, no sandwich border-bottom on .dl-bento-head, zero !important
  assert.match(css, /\.app-sidebar \.nav-tab\.active,[\s\S]*background:\s*var\(--bg-surface\);/);
  assert.match(css, /--surface-2:\s*transparent;/);
  assert.match(css, /\.dl-bento-head\s*\{[\s\S]*border-bottom:\s*none;/);
  assert.match(css, /\.dl-bento-hero \.dl-flashcard\s*\{[\s\S]*border:\s*none;[\s\S]*background:\s*transparent;/);
  assert.match(css, /\.app-sidebar \.tab-pill\s*\{[\s\S]*border:\s*none;[\s\S]*background:\s*transparent;/);
  const uncommented = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(uncommented.includes('!important'), false, 'design-system.css must contain zero !important rules');
});

test('Heute opens directly in fullscreen, Esc & top button exit cleanly, and card header is uncluttered', () => {
  const appJs = readV2('app.js');
  const loopJs = readV2('daily-loop.js');
  const html = readV2('index.html');

  // Clicking Heute enters fullscreen directly; other tabs exit fullscreen
  assert.match(appJs, /if \(targetTab === 'today'\)[\s\S]*window\.__toggleVocabFocusMode\?\.\(true\);/);
  assert.match(html, /id="vocab-focus-exit-btn"[\s\S]*Übersicht[\s\S]*Esc/);

  // Card header omits cluttered labels (Aktive Karte, Passiv → Aktiv) and places tempo ignore / fullscreen inside more-menu popover
  const headStart = loopJs.indexOf('<div class="dl-bento-head">');
  const popoverStart = loopJs.indexOf('id="dl-more-menu-popover"', headStart);
  const headSlice = loopJs.slice(headStart, popoverStart);
  assert.equal(headSlice.includes('Aktive Karte'), false, 'Card header must not show Aktive Karte clutter');
  assert.equal(headSlice.includes('Passiv → Aktiv'), false, 'Card header must not show Passiv → Aktiv clutter');
  assert.equal(headSlice.includes('id="dl-tempo-ignore-btn"'), false, 'Tempo ignore button must live inside more-menu popover');
  assert.equal(headSlice.includes('id="dl-card-fs-btn"'), false, 'Fullscreen toggle button must live inside more-menu popover');
});

test('Wortliste & CEFR polish: 2 core tabs + Paper status select, clickable frameless rows without Details button, slim CEFR strip', () => {
  const html = readV2('index.html');
  const appJs = readV2('app.js');
  const css = readV2('design-system.css');

  // Paper status dropdown with clean symbols
  assert.ok(html.includes('id="manager-status-select"'));
  assert.match(html, /○ Neu/);
  assert.match(html, /◐ Am Lernen/);
  assert.match(html, /↻ Daily Loop/);
  assert.match(html, /! Schwierig/);
  assert.match(html, /✓ Gemeistert/);

  // Only 2 core segmented buttons (Alle, Daily Loop) + status dropdown synced
  assert.match(appJs, /const quickStatuses = \[\s*\{ id: 'all', label: 'Alle' \},\s*\{ id: 'loop', label: 'Daily Loop' \}/);
  assert.ok(appJs.includes("document.getElementById('manager-status-select')"));

  // Whole row clickable, no boxed Details button, quiet Paper glyph on row
  assert.ok(appJs.includes('class="vocab-status-glyph'));
  assert.ok(appJs.includes('class="vocab-ghost-icon speak-row-btn"'));
  assert.equal(appJs.includes("<span>${isExpanded ? 'Weniger' : 'Details'}</span>"), false, 'Boxed Details button must be removed');

  // Slim 5-column CEFR panel
  assert.match(css, /\.cefr-progress-grid\.cefr-stacked-panel\s*\{[\s\S]*grid-template-columns:\s*repeat\(5,\s*minmax\(0,\s*1fr\)\)/);
});

test('Ordner, Reader & KI-Editor: editorial slash breadcrumbs, frameless word rows & Reader long-press action tray', () => {
  const folderJs = readV2('folder-tree.js');
  const readerJs = readV2('book-reader.js');
  const html = readV2('index.html');
  const css = readV2('design-system.css');

  assert.ok(folderJs.includes('ft-breadcrumbs-editorial'));
  assert.ok(folderJs.includes('<span class="ft-crumb-sep" aria-hidden="true">/</span>'));
  assert.ok(folderJs.includes('ft-word-editorial'));
  assert.ok(readerJs.includes('class="br-saved-row"'));
  assert.ok(readerJs.includes('br-saved-row-actions'));
  assert.ok(html.includes('class="ed-ai-quickbar"'));
  assert.ok(css.includes('.br-saved-row.is-actions-open .br-saved-row-actions'));
});

test('Podcast & Tempo polish: no voice name in intro, report_narrative style preset, 1.5s default pause & emerald tempo shimmer', () => {
  const podJs = readV2('vocab-podcast.js');
  const css = readV2('design-system.css');

  // No voice self-announcement in intro
  assert.equal(podJs.includes('mit ${selectedVoice}'), false, 'Spoken podcast intro must not announce voice/model name');
  assert.match(podJs, /let pauseSec = 1\.5;/);
  assert.ok(podJs.includes('Skript bearbeiten / Studio'));
  assert.ok(podJs.includes('id="pod-export-txt-btn"'));

  // report_narrative style exists & generates natural narrative segments
  const reportStyle = PODCAST_STUDIO_STYLES.find((s) => s.id === 'report_narrative');
  assert.ok(reportStyle, 'report_narrative style preset should exist');
  const prompt = buildPodcastDirectorPrompt({
    items: [{ id: 'w1', word: 'resilient', translation: 'widerstandsfähig', language: 'en', example: 'Communities remain resilient.' }],
    style: 'report_narrative',
  });
  assert.match(prompt, /Radio-Bericht|Referat/);
  assert.match(prompt, /keine Modell- oder Stimmennamen/);

  const offline = buildOfflineCustomPodcastScript({
    items: [{ id: 'w1', word: 'resilient', translation: 'widerstandsfähig', language: 'en', example: 'Communities remain resilient.' }],
    style: 'report_narrative',
    pauseSec: 1.5,
  });
  assert.ok(offline.segments.some((s) => s.label.includes('Bericht')));

  // Calm emerald veil shimmer on tempo-suggested rating button (disabled on E-Ink & reduced-motion)
  assert.match(css, /@keyframes tempoEmeraldVeil/);
  assert.match(css, /\[data-theme="eink"\] \.dl-rate-btn\.is-tempo-suggested[\s\S]*animation:\s*none;/);
});

test('Index OS Lernserie full page (780px) & symmetric mobile two-curtain guarantees', () => {
  const html = readV2('index.html');
  const appJs = readV2('app.js');
  const uxJs = readV2('ux-assistant.js');
  const css = readV2('design-system.css');

  // Dedicated Lernserie full page + airy 780px reading column + CTA -> Heute fullscreen + Detail-Statistiken link
  assert.match(html, /id="view-streak"/);
  assert.match(html, /id="streak-page-stage"/);
  assert.match(css, /\.streak-reading-column\s*\{[\s\S]*max-width:\s*780px;/);
  assert.match(appJs, /stage\.querySelector\('#streak-today-action-btn'\)[\s\S]*switchToTab\('today'\);[\s\S]*window\.__toggleVocabFocusMode\?\.\(true\);/);
  assert.match(appJs, /stage\.querySelector\('#streak-open-stats-link'\)[\s\S]*openStatsModal\(\);/);
  assert.match(css, /\.streak-cal-day\.is-selected::after\s*\{[\s\S]*width:\s*14px;/);

  // Mutual exclusion between left mobile sidebar curtain and right Kurs-Chat curtain
  assert.match(appJs, /window\.__closeKursChatDrawer\?\.\(\);/);
  assert.match(appJs, /window\.__closeMobileSidebar\s*=\s*closeMobileSidebar;/);
  assert.match(uxJs, /window\.__closeMobileSidebar\?\.\(\);/);
  assert.match(uxJs, /window\.__closeKursChatDrawer\s*=\s*closeDrawer;/);

  // Android/iOS system-back-safe left swipe start zone (16px..56px) + 1:1 translate3d on both curtains
  assert.match(appJs, /e\.clientX < 16 \|\| e\.clientX > 56/);
  assert.match(appJs, /sidebarEl\.style\.transform = `translate3d\(\$\{tx\}px, 0, 0\)`;/);
  assert.match(uxJs, /drawer\.style\.transform = `translate3d\(\$\{tx\}px, 0, 0\)`;/);

  // 4 explicit Kurs-Chat guarantees:
  // 1) Opaque #F5F2EB surface with backdrop-filter: none
  assert.match(css, /--kc-surface:\s*#F5F2EB;/);
  assert.match(css, /\.ux-chat-drawer\s*\{[\s\S]*opacity:\s*1;[\s\S]*backdrop-filter:\s*none;/);
  // 2) No hover tooltip on right edge zone
  assert.equal(uxJs.includes('rightEdgeZone.title ='), false, 'Right edge zone must not set a native hover title tooltip');
  // 3) Unified backdrop veil & mobile touch-action: none for true 1:1 dragging
  assert.match(css, /\.sidebar-backdrop\s*\{[\s\S]*background-color:\s*rgba\(31,\s*31,\s*29,\s*0\.16\);/);
  assert.match(css, /\.ux-chat-backdrop\s*\{[\s\S]*background-color:\s*rgba\(31,\s*31,\s*29,\s*0\.16\);/);
  assert.match(css, /@media \(max-width: 639px\)\s*\{[\s\S]*\.ux-right-edge-zone\s*\{[\s\S]*touch-action:\s*none;/);
  // 4) Single-row scrollable quick-chips + min-width: 0 input + flex-shrink: 0 send button
  assert.match(css, /\.ux-chips-row\s*\{[\s\S]*flex-wrap:\s*nowrap;[\s\S]*overflow-x:\s*auto;/);
  assert.match(css, /\.ux-quick-chip\s*\{[\s\S]*flex-shrink:\s*0;[\s\S]*white-space:\s*nowrap;/);
  assert.match(css, /\.ux-chat-drawer \.ux-chat-form \.ux-chat-input\s*\{[\s\S]*min-width:\s*0;/);
  assert.match(css, /\.ux-send-btn\s*\{[\s\S]*flex-shrink:\s*0;/);
});

