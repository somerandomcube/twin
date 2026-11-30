// Notes: per-account notes with search; saved as you type.
import { h, debounce, uid } from '../util.js';
import { list } from '../store.js';
import { confirmBox } from '../core.js';
import { ICON } from '../icons.js';

export async function open(ctx) {
  let notes = await list.get('notes', ctx.owner);
  const store = () => list.set('notes', notes, ctx.owner);
  let flush = null;

  ctx.nav.push({ title: 'Notes', right: h('button.nb-icon', { 'aria-label': 'New note', html: ICON.edit, onclick: () => edit(null) }) }, (body, pg) => {
    const search = h('input.search', { type: 'search', placeholder: 'Search' });
    const listEl = h('div.group.notes-list');
    const count = h('div.foot-count');
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      const shown = notes.filter((n) => !q || n.text.toLowerCase().includes(q)).sort((a, b) => b.updated - a.updated);
      listEl.replaceChildren();
      listEl.hidden = !shown.length;
      for (const n of shown) {
        const [first, ...rest] = n.text.trim().split('\n');
        const d = new Date(n.updated);
        const when = d.toDateString() === new Date().toDateString()
          ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
          : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
        listEl.append(h('button.row.note-row', { onclick: () => edit(n) },
          h('div.note-txt', h('b', first.slice(0, 80) || 'New note'), h('small', h('span.note-when', when), ' ', rest.join(' ').trim().slice(0, 90) || 'No additional text'))));
      }
      count.textContent = notes.length ? `${notes.length} note${notes.length === 1 ? '' : 's'}` : '';
      empty.hidden = notes.length > 0;
    };
    const empty = h('div.empty', h('span.gi.big', { html: ICON.edit }), h('p', 'No notes yet'), h('button.btn.primary', { onclick: () => edit(null) }, 'New note'));
    search.addEventListener('input', draw);
    body.append(search, empty, listEl, count);
    pg.onShow = () => { if (flush) flush(); flush = null; draw(); };
    draw();
  });

  function edit(note) {
    const n = note ? { ...note } : { id: uid(), text: '', created: Date.now(), updated: Date.now() };
    let editor = null;
    const persist = () => {
      if (!editor) return;
      if (editor.value === n.text) return;
      n.text = editor.value;
      n.updated = Date.now();
      const i = notes.findIndex((x) => x.id === n.id);
      if (!n.text.trim()) { if (i >= 0) notes.splice(i, 1); }
      else if (i >= 0) notes[i] = { ...n };
      else notes.unshift({ ...n });
      store();
    };
    flush = persist;
    const deb = debounce(persist, 350);
    const pg = ctx.nav.push({ title: '', large: false, back: 'Notes', right: h('button.nb-icon', { 'aria-label': 'Delete note', html: ICON.trash, onclick: async () => {
      if (!(await confirmBox('Delete this note?', '', { ok: 'Delete', danger: true }))) return;
      notes = notes.filter((x) => x.id !== n.id);
      store();
      editor = null;
      pg.pop();
    } }) }, (body) => {
      editor = h('textarea.note-ed', { placeholder: 'Start typing…' });
      editor.value = n.text;
      editor.addEventListener('input', deb);
      editor.addEventListener('blur', persist);
      const d = new Date(n.updated);
      body.append(h('div.note-date', d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) + ' at ' + d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })), editor);
      if (!note) setTimeout(() => editor && editor.focus(), 360);
    });
  }

  return { onClose: () => { if (flush) flush(); } };
}
