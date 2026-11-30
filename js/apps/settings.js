// Settings: account, wallpaper, display, sounds, passcode & lock, accounts, shortcuts, backup, about.
import { h, sfx, buzz, reflow, pickFiles, uid } from '../util.js';
import { S, save, saveDevice, visible, all, isOwner, front, setPin, pinOK, pinInUse, AVATAR_COLORS, list, photos, photoRec, addPhoto, addProfile } from '../store.js';
import { storage, wipeAll, blobs } from '../db.js';
import { T, overlay, toggle, segmented, confirmBox, promptBox, actionSheet, toast, applyTheme, refreshStatus } from '../core.js';
import { avatarEl, ICON } from '../icons.js';
import { slider } from '../editor.js';
import { addShortcut } from '../home.js';

const ACCENTS = ['#0a84ff', '#5e5ce6', '#bf5af2', '#ff375f', '#ff9f0a', '#ffd60a', '#30d158', '#64d2ff', '#8e8e93'];
const AUTOLOCK = [[0, 'Immediately'], [60, 'After 1 minute'], [300, 'After 5 minutes'], [900, 'After 15 minutes'], [-1, 'Never']];
const LOCKSLEEP = [[15, '15 seconds'], [30, '30 seconds'], [60, '1 minute'], [0, 'Never']];
const TIMEOUT = [[0, 'Never'], [30, '30 seconds'], [60, '1 minute'], [120, '2 minutes'], [300, '5 minutes']];
const label = (opts, v) => (opts.find((o) => o[0] === v) || opts[0])[1];

const sIcon = (name, bg) => h('span.s-ico', { style: { background: bg }, html: ICON[name] });
function row({ icon = null, label: l, sub = null, value = null, onclick = null, right = null, chevron = !!onclick, danger = false }) {
  const kids = [icon, h('span.row-label' + (danger ? '.danger' : ''), l, sub ? h('small', sub) : null), value != null ? h('span.row-value', value) : null, right,
    chevron ? h('span.row-chev', { html: ICON.chev }) : null];
  return onclick ? h('button.row', { onclick }, kids) : h('div.row', kids);
}
const group = (title, rows, foot) => h('div.sgroup', title ? h('div.group-title', title) : null, h('div.group', rows.filter(Boolean)), foot ? h('div.group-foot', foot) : null);

// Passcode entry sheet. Resolves to the digits, or null if cancelled.
function askCode(title, { len = 4, allowLen = false, sub = '' } = {}) {
  return new Promise((res) => {
    let val = null, code = '', onKey = null;
    overlay((box, close) => {
      const t = h('div.sheet-title', title);
      const s = h('p.hint.center', sub);
      const dots = h('div.kp-dots.dark');
      const draw = () => dots.replaceChildren(...Array.from({ length: len }, (_, i) => h('i' + (i < code.length ? '.on' : ''))));
      const press = (d) => {
        if (code.length >= len) return;
        code += d; sfx.key(); buzz(5); draw();
        if (code.length === len) setTimeout(() => { val = code; close(); }, 140);
      };
      const lenBtn = allowLen ? h('button.link', { onclick: () => { len = len === 4 ? 6 : 4; code = ''; lenBtn.textContent = len === 4 ? 'Use 6 digits' : 'Use 4 digits'; draw(); } }, 'Use 6 digits') : null;
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
      const grid = h('div.kp-grid.light', keys.map((d) => h('button.kp-key', { onpointerdown: (e) => { e.preventDefault(); press(d); } }, h('b', d))),
        h('span'), h('button.kp-key', { onpointerdown: (e) => { e.preventDefault(); press('0'); } }, h('b', '0')),
        h('button.kp-key.kp-fn', { html: ICON.del, onpointerdown: (e) => { e.preventDefault(); code = code.slice(0, -1); draw(); } }));
      onKey = (e) => { if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') { code = code.slice(0, -1); draw(); } };
      addEventListener('keydown', onKey);
      box.append(h('div.grab'), t, s, dots, grid, lenBtn ? h('div.center', lenBtn) : null);
      draw();
    }, { onClose: () => { removeEventListener('keydown', onKey); res(val); } });
  });
}

export function open(ctx) {
  const p = ctx.profile;
  const nav = ctx.nav;
  const refreshAll = () => { save(p); applyTheme(); if (T.renderLock) T.renderLock(); if (T.renderHome && p === S.cur) T.renderHome(); };

  function rootPage() {
    nav.push({ title: 'Settings' }, (body, pg) => {
      const draw = () => {
        body.querySelectorAll('.sgroup, .s-profile').forEach((e) => e.remove());
        body.append(
          h('button.s-profile', { onclick: accountPage }, avatarEl(p, 58),
            h('span.row-label', p.name || 'Your account', h('small', `${p.hidden ? 'Hidden account' : isOwner(p) ? 'Owner' : 'Account'} · ${p.sys.deviceName}`)), h('span.row-chev', { html: ICON.chev })),
          group(null, [
            row({ icon: sIcon('image', '#32ade6'), label: 'Wallpaper & Lock Screen', onclick: () => T.openEditor(p) }),
            row({ icon: sIcon('edit', '#5e5ce6'), label: 'Home Screen', onclick: () => T.openEditor(p, { tab: 'home' }) }),
            row({ icon: sIcon('sun', '#0a84ff'), label: 'Display & Brightness', onclick: displayPage }),
            row({ icon: sIcon('sound', '#ff375f'), label: 'Sounds & Haptics', onclick: soundsPage }),
          ]),
          group(null, [
            row({ icon: sIcon('lock', '#ff9f0a'), label: 'Passcode & Lock', value: p.pin ? 'On' : 'Off', onclick: lockPage }),
            row({ icon: sIcon('users', '#30d158'), label: 'Accounts', value: String(visible().length + (p.hidden ? 1 : 0)), onclick: accountsPage }),
            row({ icon: sIcon('share', '#8e8e93'), label: 'Shortcuts', value: String(p.shortcuts.length), onclick: shortcutsPage }),
          ]),
          group(null, [
            row({ icon: sIcon('trash', '#636366'), label: 'Storage & Backup', onclick: storagePage }),
            row({ icon: sIcon('gear', '#636366'), label: 'About', onclick: aboutPage }),
          ]),
        );
      };
      pg.onShow = draw;
      draw();
    });
  }

  // ---- Account ----
  function accountPage() {
    nav.push({ title: 'Account', back: 'Settings' }, (body, pg) => {
      const draw = () => {
        body.querySelectorAll('.sgroup, .s-avatar').forEach((e) => e.remove());
        const emojis = ['', '😀', '😎', '🦊', '🐼', '🐯', '🌸', '⚡', '🎮', '🎧', '⚽', '🧩', '🚀', '🌙'];
        body.append(
          h('div.s-avatar', avatarEl(p, 88)),
          group('Name', [row({ label: p.name || 'Add your name', onclick: async () => {
            const v = await promptBox('Your name', { value: p.name, max: 24 });
            if (v !== null && v.trim()) { p.name = v.trim(); refreshAll(); draw(); }
          } })]),
          group('Picture', [h('div.row.wrap', h('div.swatches', AVATAR_COLORS.map((c) => h('button.sw' + (c === p.avatar.color ? '.on' : ''), { style: { background: c }, onclick: () => { p.avatar.color = c; refreshAll(); draw(); } })))),
            h('div.row.wrap', h('div.emoji-grid', emojis.map((e) => h('button.emoji' + (e === p.avatar.emoji ? '.on' : ''), { onclick: () => { p.avatar.emoji = e; refreshAll(); draw(); } }, e || 'Aa'))))]),
          !isOwner(p) ? group(null, [row({ label: 'Delete this account', danger: true, chevron: false, onclick: deleteSelf })],
            'Removes this account’s wallpaper, photos, notes, events and settings from this phone.') : null,
        );
      };
      draw();
    });
  }
  async function deleteSelf() {
    if (!(await confirmBox(`Delete “${p.name}”?`, 'Everything in this account is erased from this phone. This can’t be undone.', { ok: 'Delete account', danger: true }))) return;
    const { removeProfile } = await import('../store.js');
    const ownerId = S.device.owner;
    await removeProfile(p.id);
    ctx.close();
    await T.switchProfile(ownerId);
    T.switchUser(S.device.front);
    toast('Account deleted');
  }

  // ---- Display ----
  function displayPage() {
    nav.push({ title: 'Display & Brightness', back: 'Settings' }, (body) => {
      const accents = h('div.swatches');
      const drawAcc = () => accents.replaceChildren(...ACCENTS.map((c) => h('button.sw' + (c === p.theme.accent ? '.on' : ''), { style: { background: c }, onclick: () => { p.theme.accent = c; refreshAll(); drawAcc(); } })));
      drawAcc();
      body.append(
        group('Appearance', [h('div.row', segmented([['light', 'Light'], ['dark', 'Dark'], ['auto', 'Automatic']], p.theme.mode, (v) => { p.theme.mode = v; refreshAll(); }))],
          'Automatic follows your phone’s own light/dark setting.'),
        group('Accent colour', [h('div.row.wrap', accents)]),
        group('Brightness', [h('div.row', slider('', { min: 0.25, max: 1, step: 0.01, value: p.sys.brightness, oninput: (v) => { p.sys.brightness = v; applyTheme(); save(p); } }))],
          'Dims Twin only. Your phone’s real brightness isn’t changed.'),
      );
    });
  }

  // ---- Sounds ----
  function soundsPage() {
    nav.push({ title: 'Sounds & Haptics', back: 'Settings' }, (body) => {
      body.append(group(null, [
        row({ label: 'Sounds', sub: 'Keypad clicks, lock, notifications, timer', right: toggle(p.sys.sounds, (v) => { p.sys.sounds = v; refreshAll(); }) }),
        row({ label: 'Vibration', sub: 'Android only: iPhones don’t let websites vibrate', right: toggle(p.sys.haptics, (v) => { p.sys.haptics = v; refreshAll(); }) }),
        row({ label: 'Do not disturb', sub: 'Notifications arrive silently, no banners', right: toggle(p.sys.dnd, (v) => { p.sys.dnd = v; save(p); }) }),
      ]));
    });
  }

  // ---- Passcode & Lock ----
  function lockPage() {
    nav.push({ title: 'Passcode & Lock', back: 'Settings' }, (body, pg) => {
      const choose = async (title, opts, key) => {
        const v = await actionSheet(title, opts.map(([val, l]) => ({ label: l + (p.sys[key] === val ? '  ✓' : ''), value: String(val) })));
        if (v === null) return;
        p.sys[key] = Number(v); save(p); draw();
      };
      const draw = () => {
        body.querySelectorAll('.sgroup').forEach((e) => e.remove());
        body.append(
          group('Passcode', p.pin ? [
            row({ label: 'Change passcode', onclick: changePin }),
            row({ label: 'Turn passcode off', danger: true, chevron: false, onclick: removePin }),
          ] : [row({ label: 'Turn passcode on', onclick: newPin })],
          p.pin ? `${p.pin.len}-digit passcode. After 5 wrong tries the keypad waits 30 seconds, longer each time.`
            : 'Without a passcode anyone can swipe straight into this account. Hidden accounts can only be opened from a lock screen that has a passcode.'),
          group('Locking', [
            row({ label: 'Lock after leaving Twin', value: label(AUTOLOCK, p.sys.autoLock), onclick: () => choose('Lock after leaving Twin', AUTOLOCK, 'autoLock') }),
            row({ label: 'Home screen turns off', value: label(TIMEOUT, p.sys.screenTimeout), onclick: () => choose('Turn off after no touches for', TIMEOUT, 'screenTimeout') }),
            row({ label: 'Lock when opening a shortcut', right: toggle(p.sys.lockOnShortcut, (v) => { p.sys.lockOnShortcut = v; save(p); }) }),
          ], 'Leaving Twin (switching apps, turning your screen off) counts as turning this phone off. Double-tap an empty spot on the home screen to lock it yourself.'),
          group('Lock screen', [
            row({ label: 'Lock screen turns off after', value: label(LOCKSLEEP, p.sys.lockSleep), onclick: () => choose('Lock screen turns off after', LOCKSLEEP, 'lockSleep') }),
            row({ label: 'Always-on display', sub: 'Dim clock while the screen is off', right: toggle(p.sys.aod, (v) => { p.sys.aod = v; save(p); }) }),
            row({ label: 'Wake with', right: segmented([[1, 'Tap'], [2, 'Double-tap']], p.sys.wakeTaps, (v) => { p.sys.wakeTaps = v; save(p); }) }),
          ], p.hidden ? 'The lock screen uses the settings of the account shown on it, not this hidden one.' : null),
        );
      };
      pg.onShow = draw;
      draw();
    });
  }
  async function checkCurrent() {
    const c = await askCode('Enter current passcode', { len: p.pin.len });
    if (c === null) return false;
    if (!pinOK(p, c)) { sfx.wrong(); toast('Wrong passcode'); return false; }
    return true;
  }
  async function pickNew() {
    const a = await askCode('New passcode', { allowLen: true, sub: 'Different accounts must use different passcodes.', len: (p.pin && p.pin.len) || 4 });
    if (a === null) return null;
    if (pinInUse(a, p)) { toast('Another account already uses that passcode'); return null; }
    const b = await askCode('Confirm passcode', { len: a.length });
    if (b === null) return null;
    if (a !== b) { toast('Passcodes didn’t match'); return null; }
    return a;
  }
  async function newPin() { const c = await pickNew(); if (c) { setPin(p, c); save(p); toast('Passcode on'); nav.top().onShow && nav.top().onShow(); } }
  async function changePin() { if (!(await checkCurrent())) return; const c = await pickNew(); if (c) { setPin(p, c); save(p); toast('Passcode changed'); } }
  async function removePin() {
    if (p.hidden) { toast('A hidden account must keep its passcode'); return; }
    if (!(await checkCurrent())) return;
    if (!(await confirmBox('Turn passcode off?', 'Anyone could swipe into this account.', { ok: 'Turn off', danger: true }))) return;
    setPin(p, null); save(p); toast('Passcode off');
    nav.top().onShow && nav.top().onShow();
  }

  // ---- Accounts ----
  function accountsPage() {
    nav.push({ title: 'Accounts', back: 'Settings' }, (body, pg) => {
      const draw = () => {
        body.querySelectorAll('.sgroup').forEach((e) => e.remove());
        const list = visible();
        if (p.hidden) list.unshift(p);
        const rows = list.map((a) => {
          const badges = [a === p ? 'This account' : null, isOwner(a) ? 'Owner' : null, a.hidden ? 'Hidden' : null, a.pin ? 'Passcode' : 'No passcode'].filter(Boolean).join(' · ');
          return row({ icon: avatarEl(a, 36), label: a.name || 'Unnamed', sub: badges, onclick: a === p ? accountPage : () => otherAccount(a) });
        });
        rows.push(row({ icon: h('span.avatar.add', { html: ICON.plus }), label: 'Add account', onclick: () => { ctx.close(); setTimeout(() => T.addAccount(), 250); } }));
        body.append(group(null, rows, 'Each account is a separate phone: its own lock screen, wallpaper, apps, photos, notes and passcode. Switch from the lock screen or the control centre (swipe down).'));
        body.append(group('Privacy', [row({ label: 'Hide this account', sub: 'Not listed anywhere; open it by typing its passcode on the lock screen', right: toggle(p.hidden, async (v) => {
          if (v) {
            if (!p.pin) { toast('Set a passcode for this account first'); draw(); return; }
            if (visible().filter((a) => a !== p).length === 0) { toast('At least one other account has to stay visible'); draw(); return; }
            p.hidden = true;
            if (S.device.front === p.id) S.device.front = visible()[0].id;
            await saveDevice();
            if (!front().pin) toast('Note: the visible lock screen has no passcode, so there is no keypad to type this account’s passcode on.', 5000);
          } else { p.hidden = false; }
          save(p); draw(); refreshStatus();
        }) })]));
      };
      pg.onShow = draw;
      draw();
    });
  }
  async function otherAccount(a) {
    const items = [{ label: `Switch to ${a.name}`, value: 'switch' }];
    if (isOwner(p)) items.push({ label: 'Delete account', value: 'del', danger: true });
    const v = await actionSheet(a.name, items);
    if (v === 'switch') { ctx.close(); setTimeout(() => T.switchUser(a.id), 250); }
    if (v === 'del') {
      if (!(await confirmBox(`Delete “${a.name}”?`, 'Everything in that account is erased from this phone. This can’t be undone.', { ok: 'Delete', danger: true }))) return;
      const { removeProfile } = await import('../store.js');
      await removeProfile(a.id);
      toast('Account deleted');
      nav.top().onShow && nav.top().onShow();
    }
  }

  // ---- Shortcuts ----
  function shortcutsPage() {
    nav.push({ title: 'Shortcuts', back: 'Settings', right: h('button.nb-icon', { 'aria-label': 'Add', html: ICON.plus, onclick: () => addShortcut() }) }, (body, pg) => {
      const draw = () => {
        body.querySelectorAll('.sgroup, .empty').forEach((e) => e.remove());
        if (!p.shortcuts.length) {
          body.append(h('div.empty', h('p', 'No shortcuts yet'), h('button.btn.primary', { onclick: () => addShortcut() }, 'Add a shortcut'),
            h('p.hint', 'A shortcut is a home screen icon that opens a real website or app, e.g. YouTube or WhatsApp.')));
          return;
        }
        body.append(group(null, p.shortcuts.map((s) => row({
          icon: h('span.s-ico', { style: { background: s.color } }, s.emoji || s.name.charAt(0).toUpperCase()),
          label: s.name, sub: s.url, onclick: async () => {
            const v = await actionSheet(s.name, [{ label: 'Edit', value: 'edit' }, { label: 'Delete', value: 'del', danger: true }]);
            if (v === 'edit') addShortcut(s);
            if (v === 'del') { p.shortcuts = p.shortcuts.filter((x) => x !== s); save(p); T.renderHome(); draw(); }
          },
        }))));
      };
      pg.onShow = draw;
      draw();
      T.ev.addEventListener('shortcuts', () => { if (body.isConnected) draw(); });
    });
  }

  // ---- Storage & backup ----
  function storagePage() {
    nav.push({ title: 'Storage & Backup', back: 'Settings' }, async (body) => {
      const used = h('span.row-value', '…'), kept = h('span.row-value', '…'), nPh = h('span.row-value', '…'), nNo = h('span.row-value', '…');
      body.append(
        group('This phone', [
          h('div.row', h('span.row-label', 'Space used'), used),
          h('div.row', h('span.row-label', 'Protected from clean-up', h('small', 'The browser may clear unprotected sites when space runs low')), kept),
        ]),
        group('This account', [h('div.row', h('span.row-label', 'Photos'), nPh), h('div.row', h('span.row-label', 'Notes'), nNo)]),
        group('Backup', [
          row({ label: 'Export this account', sub: 'One file with settings, photos, notes and events', onclick: exportBackup }),
          row({ label: 'Import a backup', sub: 'Adds it as a new account on this phone', onclick: importBackup }),
        ], 'Twin keeps everything in this browser on this phone. Clearing the browser’s site data, or uninstalling Twin, erases it. Export a backup to keep a copy.'),
      );
      try { const e = await navigator.storage.estimate(); used.textContent = (e.usage / 1048576).toFixed(1) + ' MB'; } catch { used.textContent = 'Unknown'; }
      try {
        const k = await navigator.storage.persisted();
        if (k) kept.textContent = 'Yes';
        else kept.replaceChildren(h('button.link', { onclick: async () => { const ok = await navigator.storage.persist(); kept.textContent = ok ? 'Yes' : 'Browser said no'; } }, 'Ask now'));
      } catch { kept.textContent = 'Unknown'; }
      if (!storage.persistent) kept.textContent = 'Storage blocked';
      nPh.textContent = String((await photos(p.id)).length);
      nNo.textContent = String((await list.get('notes', p.id)).length);
    });
  }
  async function exportBackup() {
    toast('Preparing backup…', 1500);
    const toB64 = (blob) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
    const ph = [];
    for (const r of await photos(p.id)) ph.push({ id: r.id, created: r.created, data: await toB64(r.blob) });
    const data = { twin: 1, exported: Date.now(), profile: p, lists: {}, photos: ph };
    for (const n of ['notes', 'events', 'cities']) data.lists[n] = await list.get(n, p.id);
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const name = `twin-${(p.name || 'account').replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a); a.click(); a.remove();
  }
  async function importBackup() {
    const [f] = await pickFiles({ accept: '.json,application/json' });
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch { toast('That file isn’t a Twin backup'); return; }
    if (!data || data.twin !== 1 || !data.profile) { toast('That file isn’t a Twin backup'); return; }
    const np = { ...data.profile, id: uid(), hidden: false };
    const idMap = {};
    for (const r of data.photos || []) {
      try { const blob = await (await fetch(r.data)).blob(); const rec = await addPhoto(np.id, blob); idMap[r.id] = rec; } catch { /* skip */ }
    }
    const fix = (w) => (w && w.type === 'photo' ? (idMap[w.id] ? { ...w, id: idMap[w.id].id } : { type: 'preset', id: 'aurora' }) : w);
    np.lock.wallpaper = fix(np.lock.wallpaper);
    if (np.home.wallpaper) np.home.wallpaper = fix(np.home.wallpaper);
    let note = '';
    if (np.pin && all().some((a) => a.pin && a.pin.len === np.pin.len && a.pin.hash === np.pin.hash)) { np.pin = null; note = ' Its passcode was removed because another account uses the same one.'; }
    for (const [n, arr] of Object.entries(data.lists || {})) await list.set(n, arr, np.id);
    await addProfile(np);
    toast(`Imported “${np.name}” as a new account.${note}`, 4500);
  }

  // ---- About ----
  function aboutPage() {
    nav.push({ title: 'About', back: 'Settings' }, (body, pg) => {
      const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
      const draw = () => {
        body.querySelectorAll('.sgroup').forEach((e) => e.remove());
        body.append(
          group(null, [
            row({ label: 'Name', value: p.sys.deviceName, onclick: async () => { const v = await promptBox('Phone name', { value: p.sys.deviceName, max: 24 }); if (v && v.trim()) { p.sys.deviceName = v.trim(); save(p); draw(); } } }),
            h('div.row', h('span.row-label', 'Software'), h('span.row-value', 'Twin 1.0')),
            h('div.row', h('span.row-label', 'Accounts on this phone'), h('span.row-value', String(visible().length + (p.hidden ? 1 : 0)))),
            h('div.row', h('span.row-label', 'Screen'), h('span.row-value', `${Math.round(innerWidth)} × ${Math.round(innerHeight)}`)),
            h('div.row', h('span.row-label', 'Installed as an app'), h('span.row-value', installed ? 'Yes' : 'No')),
          ]),
          installed ? null : group('Install on your phone', [h('div.row.wrap', h('p.hint.left',
            'Android (Chrome): open Twin’s https:// link, tap ⋮ then “Install app”.', h('br'),
            'iPhone (Safari): open the link, tap Share then “Add to Home Screen”.', h('br'),
            'It then opens full screen from its own icon, straight to the lock screen, and works offline.'))]),
          isOwner(p) ? group(null, [row({ label: 'Erase this phone', danger: true, chevron: false, onclick: eraseAll })],
            'Deletes every account, photo, note and setting in Twin on this phone and starts setup again.') : null,
        );
      };
      draw();
    });
  }
  async function eraseAll() {
    if (!(await confirmBox('Erase this phone?', 'Every account and everything in them is deleted. This can’t be undone.', { ok: 'Erase', danger: true }))) return;
    if (!(await confirmBox('Are you sure?', 'Last chance. Export backups first if you want to keep anything.', { ok: 'Erase everything', danger: true }))) return;
    await wipeAll();
    location.reload();
  }

  rootPage();
  return {};
}
