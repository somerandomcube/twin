// Photos: per-account library. Import, view, share, delete, set as wallpaper.
import { h, gesture, pickFiles, reflow } from '../util.js';
import { S, photos, photoURL, deletePhoto, addPhoto, save, photoRec } from '../store.js';
import { T, confirmBox, actionSheet, toast, pushBack, dropBack } from '../core.js';
import { photoWall } from '../editor.js';
import { ICON } from '../icons.js';

export async function open(ctx) {
  let recs = [];
  let grid, count, empty;
  const root = ctx.nav.push({ title: 'Photos', right: h('button.nb-icon', { 'aria-label': 'Import photos', html: ICON.plus, onclick: importPhotos }) }, (body) => {
    grid = h('div.ph-grid');
    count = h('div.foot-count');
    empty = h('div.empty', h('span.gi.big', { html: ICON.image }), h('p', 'No photos in this account'),
      h('button.btn.primary', { onclick: importPhotos }, 'Import photos'), h('p.hint', 'Photos you take with Camera appear here too.'));
    body.append(empty, grid, count);
  });
  async function refresh() {
    recs = await photos(ctx.owner);
    empty.hidden = recs.length > 0;
    grid.replaceChildren(...recs.map((r, i) => {
      const t = h('button.ph-item', { onclick: () => view(i) });
      photoURL(r.id, true).then((u) => { if (u) t.style.backgroundImage = `url("${u}")`; });
      return t;
    }));
    count.textContent = recs.length ? `${recs.length} photo${recs.length === 1 ? '' : 's'}` : '';
  }
  async function importPhotos() {
    const files = await pickFiles({ accept: 'image/*', multiple: true });
    if (!files.length) return;
    toast(`Importing ${files.length}…`, 1200);
    let ok = 0;
    for (const f of files) { try { await addPhoto(ctx.owner, f); ok++; } catch { /* skip unreadable */ } }
    if (ok < files.length) toast(`${files.length - ok} file(s) couldn’t be read`);
    refresh();
  }

  function view(index) {
    let i = index;
    const img = h('img.pv-img', { alt: '' });
    const date = h('div.pv-date');
    const close = (fromBack) => {
      if (fromBack !== true) dropBack(close);
      el.classList.remove('in');
      ctx.setDark(false);
      setTimeout(() => el.remove(), 260);
    };
    const show = async () => {
      const r = recs[i];
      if (!r) { close(); return; }
      const d = new Date(r.created);
      date.replaceChildren(h('b', d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })), h('small', d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })));
      img.src = (await photoURL(r.id)) || '';
    };
    const share = async () => {
      const r = await photoRec(recs[i].id);
      const file = new File([r.blob], `twin-${recs[i].id}.jpg`, { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file] }).catch(() => {});
      else {
        const a = h('a', { href: URL.createObjectURL(r.blob), download: file.name });
        document.body.append(a); a.click(); a.remove();
      }
    };
    const setWall = async () => {
      const v = await actionSheet('Use as wallpaper', [{ label: 'Lock screen', value: 'lock' }, { label: 'Home screen', value: 'home' }, { label: 'Both', value: 'both' }]);
      if (!v) return;
      const p = ctx.profile, w = photoWall(recs[i]);
      if (v === 'lock' || v === 'both') p.lock.wallpaper = w;
      if (v === 'both') { p.home.same = true; }
      if (v === 'home') { p.home.same = false; p.home.wallpaper = { ...w }; }
      if (v === 'lock' && p.home.same) { p.home.same = false; p.home.wallpaper = p.home.wallpaper || { type: 'preset', id: 'aurora' }; }
      save(p);
      if (T.renderLock) T.renderLock();
      if (p === S.cur && T.renderHome) T.renderHome();
      toast('Wallpaper set. Long-press the lock screen to adjust it.');
    };
    const del = async () => {
      if (!(await confirmBox('Delete this photo?', 'It will be removed from this account.', { ok: 'Delete', danger: true }))) return;
      await deletePhoto(recs[i].id);
      await refresh();
      if (!recs.length) { close(); return; }
      i = Math.min(i, recs.length - 1);
      show();
    };
    const stage = h('div.pv-stage', img);
    const el = h('div.pviewer',
      h('div.pv-top', h('button.nb-back', { onclick: () => close() }, h('span.gi', { html: ICON.back }), h('span', 'Photos')), date, h('span.nb-spacer')),
      stage,
      h('div.pv-bar',
        h('button.nb-icon', { 'aria-label': 'Share', html: ICON.share, onclick: share }),
        ctx.locked ? null : h('button.pv-wall', { onclick: setWall }, 'Use as wallpaper'),
        h('button.nb-icon', { 'aria-label': 'Delete', html: ICON.trash, onclick: del })));
    gesture(stage, {
      onMove: (s) => { img.style.transform = `translateX(${s.dx}px)`; },
      onEnd: (s) => {
        img.style.transform = '';
        if (s.dx < -60 && i < recs.length - 1) { i++; show(); }
        else if (s.dx > 60 && i > 0) { i--; show(); }
        else if (s.dy > 120 && Math.abs(s.dx) < 60) close();
      },
      onTap: () => el.classList.toggle('chrome-off'),
    });
    ctx.win.append(el);
    reflow(el);
    el.classList.add('in');
    ctx.setDark(true);
    close.lockSafe = ctx.locked;
    pushBack(close);
    show();
  }

  await refresh();
  if (ctx.args && ctx.args.view) { const k = recs.findIndex((r) => r.id === ctx.args.view); if (k >= 0) view(k); }
  return { onClose: () => {} };
}
