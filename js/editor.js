// editor.js: lock screen + home screen customisation (live, full-screen preview).
import { h, $, gesture, clamp, pickFiles, sfx } from './util.js';
import { S, save, addPhoto, photos, photoURL } from './store.js';
import { T, overlay, toggle, segmented, toast } from './core.js';
import { PRESETS, SWATCHES, paintWall, wallThumb, wallIsLight } from './wallpapers.js';
import { makeFace, FONTS, LAYOUTS } from './lock.js';
import { iconTile, ICON } from './icons.js';

export const CLOCK_COLORS = ['#ffffff', '#1c1c1e', '#ffd60a', '#ff9f0a', '#ff6482', '#bf5af2', '#64d2ff', '#30d158', '#d8c3a5'];

export function slider(label, { min, max, step, value, fmt, oninput }) {
  const out = h('span.sl-val', fmt ? fmt(value) : '');
  const inp = h('input.slider', { type: 'range', min: String(min), max: String(max), step: String(step) });
  inp.value = String(value);
  inp.addEventListener('input', () => { if (fmt) out.textContent = fmt(+inp.value); oninput(+inp.value); });
  return h('div.ctl', h('div.ctl-head', h('span', label), out), inp);
}
export const ctlRow = (label, control) => h('div.ctl.row-ctl', h('span', label), control);

// Pick a photo from the account's library or import one. Resolves to a photo record or null.
export function pickPhoto(owner) {
  return new Promise((res) => {
    let val = null;
    overlay((box, close) => {
      const grid = h('div.pp-grid');
      const imp = h('button.btn.primary', { onclick: async () => {
        const files = await pickFiles({ accept: 'image/*' });
        if (!files.length) return;
        imp.disabled = true; imp.textContent = 'Importing…';
        try { val = await addPhoto(owner, files[0]); close(); }
        catch (e) { toast(e.message || 'Could not import that image'); imp.disabled = false; imp.textContent = 'Import from this device'; }
      } }, 'Import from this device');
      box.append(h('div.grab'), h('div.sheet-title', 'Choose a photo'), h('div.sheet-body', imp, grid));
      photos(owner).then((recs) => {
        if (!recs.length) { grid.append(h('p.hint', 'No photos in this account yet. Imported photos also appear in the Photos app.')); return; }
        for (const r of recs) {
          const t = h('button.pp-item', { onclick: () => { val = r; close(); } });
          photoURL(r.id, true).then((u) => { if (u) t.style.backgroundImage = `url("${u}")`; });
          grid.append(t);
        }
      });
    }, { lockSafe: true, onClose: () => res(val) });
  });
}
export const photoWall = (rec) => ({ type: 'photo', id: rec.id, x: 50, y: 50, zoom: 1, lum: rec.lum });

// A strip of wallpaper choices (presets, colours, photo). onPick(wallpaperObject).
export function wallChooser(owner, current, onPick) {
  const strip = h('div.strip');
  const colors = h('div.strip.small');
  const draw = (cur) => {
    strip.replaceChildren(...[
      h('button.wchoice.photo-pick', { onclick: async () => { const r = await pickPhoto(owner); if (r) { onPick(photoWall(r)); draw(photoWall(r)); } } },
        h('span.gi', { html: ICON.image }), h('small', 'Photo')),
      cur && cur.type === 'photo' ? h('button.wchoice.on', wallThumb(cur)) : null,
      ...PRESETS.map((p) => h('button.wchoice' + (cur && cur.type === 'preset' && cur.id === p.id ? '.on' : ''),
        { title: p.name, onclick: () => { const w = { type: 'preset', id: p.id }; onPick(w); draw(w); } }, wallThumb({ type: 'preset', id: p.id })))].filter(Boolean));
    const custom = h('input.color-in', { type: 'color', value: cur && cur.type === 'color' ? cur.color : '#333333' });
    custom.addEventListener('input', () => { const w = { type: 'color', color: custom.value }; onPick(w); });
    custom.addEventListener('change', () => draw({ type: 'color', color: custom.value }));
    colors.replaceChildren(...SWATCHES.map((c) => h('button.sw' + (cur && cur.type === 'color' && cur.color === c ? '.on' : ''),
      { style: { background: c }, onclick: () => { const w = { type: 'color', color: c }; onPick(w); draw(w); } })),
      h('label.sw.custom', { title: 'Any colour' }, custom));
  };
  draw(current);
  return h('div', strip, colors);
}

export function openEditor(p, { tab = 'wall' } = {}) {
  const d = structuredClone({ lock: p.lock, home: p.home });
  overlay((box, close) => {
    const prevWall = h('div.wall', h('div.wall-fill'));
    const face = makeFace();
    const fakeBottom = h('div.lock-bottom.fake', h('span.lock-round', { html: ICON.torch }), h('div.lock-mid', h('div.lock-hint', 'Swipe up to open')), h('span.lock-round', { html: ICON.camera }));
    const lockView = h('div.ed-lock', h('div.lock-face', face.el), fakeBottom);
    const homeGrid = h('div.ed-home', h('div.ed-grid', [...p.layout.pages[0], ...p.layout.dock].slice(0, 12).map((id) => h('div.ed-app', iconTile(id, p)))));
    const preview = h('div.ed-preview', prevWall, lockView, homeGrid);
    let mode = tab === 'home' ? 'home' : 'lock';

    const redraw = () => {
      if (mode === 'home') {
        const wp = d.home.same || !d.home.wallpaper ? d.lock.wallpaper : d.home.wallpaper;
        paintWall(prevWall, wp, { dim: d.home.dim, blur: d.home.blur });
      } else paintWall(prevWall, d.lock.wallpaper, { dim: d.lock.dim, blur: d.lock.blur });
      face.render(d.lock);
      preview.classList.toggle('show-home', mode === 'home');
      preview.classList.toggle('light-wall', wallIsLight(d.lock.wallpaper) && d.lock.dim < 0.3);
      homeGrid.classList.toggle('nolabels', !d.home.labels);
    };

    // Drag the preview to move a photo wallpaper.
    gesture(preview, {
      onStart: () => {
        const wp = mode === 'home' && !d.home.same ? d.home.wallpaper : d.lock.wallpaper;
        if (!wp || wp.type !== 'photo') return false;
        preview._wp = wp; preview._x0 = wp.x; preview._y0 = wp.y;
      },
      onMove: (s) => {
        const wp = preview._wp, r = preview.getBoundingClientRect();
        wp.x = clamp(preview._x0 - (s.dx / r.width) * 100 / (wp.zoom || 1), 0, 100);
        wp.y = clamp(preview._y0 - (s.dy / r.height) * 100 / (wp.zoom || 1), 0, 100);
        redraw();
      },
    });

    const pane = h('div.ed-pane');
    const tabs = [['wall', 'Wallpaper'], ['clock', 'Clock'], ['more', 'Extras'], ['home', 'Home screen']];
    const tabBar = h('div.ed-tabs');
    const showTab = (t) => {
      tab = t;
      mode = t === 'home' ? 'home' : 'lock';
      tabBar.replaceChildren(...tabs.map(([k, l]) => h('button' + (k === t ? '.on' : ''), { onclick: () => { sfx.tap(); showTab(k); } }, l)));
      pane.replaceChildren(...build[t]());
      pane.scrollTop = 0;
      redraw();
    };

    const build = {
      wall: () => {
        const parts = [wallChooser(p.id, d.lock.wallpaper, (w) => {
          const changed = (w.type === 'photo') !== (d.lock.wallpaper.type === 'photo') || w.type === 'photo';
          d.lock.wallpaper = w;
          if (wallIsLight(w) && d.lock.color === '#ffffff') d.lock.color = '#1c1c1e';
          else if (!wallIsLight(w) && d.lock.color === '#1c1c1e') d.lock.color = '#ffffff';
          redraw();
          if (changed) showTabSoon();
        })];
        if (d.lock.wallpaper.type === 'photo') {
          parts.push(slider('Zoom', { min: 1, max: 3, step: 0.01, value: d.lock.wallpaper.zoom || 1, fmt: (v) => v.toFixed(1) + '×', oninput: (v) => { d.lock.wallpaper.zoom = v; redraw(); } }),
            h('p.hint', 'Drag the preview to move the photo.'));
        }
        parts.push(
          slider('Darken', { min: 0, max: 0.7, step: 0.01, value: d.lock.dim, fmt: (v) => Math.round(v * 100) + '%', oninput: (v) => { d.lock.dim = v; redraw(); } }),
          slider('Blur', { min: 0, max: 30, step: 1, value: d.lock.blur, fmt: (v) => v + ' px', oninput: (v) => { d.lock.blur = v; redraw(); } }));
        return parts;
      },
      clock: () => {
        const fonts = h('div.strip', FONTS.map((f) => h('button.fchoice.f-' + f.id + (f.id === d.lock.font ? '.on' : ''),
          { onclick: () => { d.lock.font = f.id; redraw(); showTab('clock'); } }, h('b', '12'), h('small', f.name))));
        const custom = h('input.color-in', { type: 'color', value: d.lock.color });
        custom.addEventListener('input', () => { d.lock.color = custom.value; redraw(); });
        const colors = h('div.strip.small', CLOCK_COLORS.map((c) => h('button.sw' + (c === d.lock.color ? '.on' : ''),
          { style: { background: c }, onclick: () => { d.lock.color = c; redraw(); showTab('clock'); } })), h('label.sw.custom', custom));
        return [
          h('div.label', 'Font'), fonts,
          h('div.label', 'Colour'), colors,
          slider('Size', { min: 0.7, max: 1.35, step: 0.01, value: d.lock.size, fmt: (v) => Math.round(v * 100) + '%', oninput: (v) => { d.lock.size = v; redraw(); } }),
          ctlRow('Layout', segmented(LAYOUTS, d.lock.layout, (v) => { d.lock.layout = v; redraw(); })),
          ctlRow('24-hour time', toggle(d.lock.h24, (v) => { d.lock.h24 = v; redraw(); })),
          ctlRow('Show seconds', toggle(d.lock.seconds, (v) => { d.lock.seconds = v; redraw(); })),
        ];
      },
      more: () => {
        const msg = h('input.field', { placeholder: 'e.g. If found, call 082 …', value: d.lock.message, maxlength: 48 });
        msg.addEventListener('input', () => { d.lock.message = msg.value; redraw(); });
        const carrier = h('input.field', { placeholder: 'Top-left text, e.g. a network name', value: d.lock.carrier, maxlength: 18 });
        carrier.addEventListener('input', () => { d.lock.carrier = carrier.value; });
        return [
          h('div.label', 'Message under the clock'), msg,
          h('div.label', 'Status bar text'), carrier,
          ctlRow('Show date', toggle(d.lock.showDate, (v) => { d.lock.showDate = v; redraw(); })),
          ctlRow('Notifications on lock screen', toggle(d.lock.notifs, (v) => { d.lock.notifs = v; })),
        ];
      },
      home: () => {
        const parts = [ctlRow('Same wallpaper as lock screen', toggle(d.home.same, (v) => {
          d.home.same = v;
          if (!v && !d.home.wallpaper) d.home.wallpaper = structuredClone(d.lock.wallpaper);
          showTab('home');
        }))];
        if (!d.home.same) parts.push(wallChooser(p.id, d.home.wallpaper, (w) => { d.home.wallpaper = w; redraw(); }));
        const hw = d.home.same ? null : d.home.wallpaper;
        if (hw && hw.type === 'photo') parts.push(slider('Zoom', { min: 1, max: 3, step: 0.01, value: hw.zoom || 1, fmt: (v) => v.toFixed(1) + '×', oninput: (v) => { hw.zoom = v; redraw(); } }));
        parts.push(
          slider('Blur', { min: 0, max: 30, step: 1, value: d.home.blur, fmt: (v) => v + ' px', oninput: (v) => { d.home.blur = v; redraw(); } }),
          slider('Darken', { min: 0, max: 0.7, step: 0.01, value: d.home.dim, fmt: (v) => Math.round(v * 100) + '%', oninput: (v) => { d.home.dim = v; redraw(); } }),
          ctlRow('App names', toggle(d.home.labels, (v) => { d.home.labels = v; redraw(); })),
          ctlRow('Date widget', toggle(d.home.glance, (v) => { d.home.glance = v; })),
          ctlRow('Icons per row', segmented([[4, '4'], [5, '5']], d.home.cols, (v) => { d.home.cols = v; })),
        );
        return parts;
      },
    };
    // Re-render the wallpaper tab after a photo is picked so the zoom slider appears.
    const showTabSoon = () => { if (tab === 'wall') setTimeout(() => showTab('wall'), 0); };

    const top = h('div.ed-top',
      h('button.ed-btn', { onclick: () => close() }, 'Cancel'),
      h('b', 'Customise'),
      h('button.ed-btn.done', { onclick: () => {
        p.lock = d.lock; p.home = d.home;
        save(p);
        if (T.renderLock) T.renderLock();
        if (p === S.cur && T.renderHome) T.renderHome();
        close();
      } }, 'Done'));
    box.append(preview, top, h('div.ed-panel', tabBar, pane));
    showTab(tab);
  }, { kind: 'editor', dismiss: false, lockSafe: true, onClose: () => { T.editorOpen = false; } });
  T.editorOpen = true;
}
