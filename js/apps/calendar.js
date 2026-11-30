// Calendar: month view, events per day; Twin notifies you when an event starts (while it's open).
import { h, uid, hm, sfx } from '../util.js';
import { S, list } from '../store.js';
import { T, emit, overlay, toggle, confirmBox, toast } from '../core.js';
import { ICON } from '../icons.js';

const firstDay = (() => {
  try { const w = new Intl.Locale(navigator.language).weekInfo || new Intl.Locale(navigator.language).getWeekInfo(); return w.firstDay % 7; } catch { return 1; }
})();
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const pad = (n) => String(n).padStart(2, '0');

export async function open(ctx) {
  let events = await list.get('events', ctx.owner);
  let month = new Date(); month.setDate(1);
  let sel = new Date();
  const store = () => {
    list.set('events', events, ctx.owner);
    if (ctx.owner === S.cur.id) { T.events = events; emit('events'); }
  };
  const pg = ctx.nav.push({ title: 'Calendar', large: false, right: h('button.nb-icon', { 'aria-label': 'New event', html: ICON.plus, onclick: () => edit(null) }) }, () => {});
  const head = h('div.cal-head');
  const grid = h('div.cal-grid');
  const dayList = h('div.cal-day');
  pg.body.append(head, grid, dayList);

  const wdNames = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(2024, 0, 7 + ((i + firstDay) % 7)); // 7 Jan 2024 is a Sunday
    return d.toLocaleDateString(undefined, { weekday: 'narrow' });
  });

  function draw() {
    const counts = {};
    for (const e of events) { const k = dayKey(new Date(e.start)); counts[k] = (counts[k] || 0) + 1; }
    head.replaceChildren(
      h('button.nb-icon', { 'aria-label': 'Previous month', html: ICON.back, onclick: () => { month.setMonth(month.getMonth() - 1); draw(); } }),
      h('b.cal-month', month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })),
      h('button.nb-icon', { 'aria-label': 'Next month', html: ICON.chev, onclick: () => { month.setMonth(month.getMonth() + 1); draw(); } }));
    grid.replaceChildren(...wdNames.map((n) => h('span.cal-wd', n)));
    const start = new Date(month);
    start.setDate(1 - ((month.getDay() - firstDay + 7) % 7));
    const today = dayKey(new Date());
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const k = dayKey(d);
      const cls = (d.getMonth() !== month.getMonth() ? '.other' : '') + (k === today ? '.today' : '') + (k === dayKey(sel) ? '.sel' : '');
      grid.append(h('button.cal-cell' + cls, { onclick: () => { sel = d; sfx.tap(); if (d.getMonth() !== month.getMonth()) { month = new Date(d); month.setDate(1); } draw(); } },
        h('span', String(d.getDate())), counts[k] ? h('i') : null));
    }
    drawDay();
  }
  function drawDay() {
    const k = dayKey(sel);
    const todays = events.filter((e) => dayKey(new Date(e.start)) === k).sort((a, b) => (b.allDay - a.allDay) || a.start - b.start);
    dayList.replaceChildren(h('div.label', sel.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })));
    if (!todays.length) { dayList.append(h('p.hint', 'No events. Tap + to add one.')); return; }
    const box = h('div.group');
    for (const e of todays) box.append(h('button.row.ev-row', { onclick: () => edit(e) },
      h('span.ev-bar'), h('span.row-label', e.title, h('small', e.allDay ? 'All day' : hm(new Date(e.start), ctx.profile.lock.h24)))));
    dayList.append(box);
  }

  function edit(ev) {
    const e = ev ? { ...ev } : { id: uid(), title: '', allDay: false, start: (() => { const d = new Date(sel); const n = new Date(); d.setHours(n.getHours() + 1, 0, 0, 0); return d.getTime(); })() };
    overlay((box, close) => {
      const title = h('input.field', { placeholder: 'Title', value: e.title, maxlength: 60 });
      const d0 = new Date(e.start);
      const date = h('input.field', { type: 'date', value: `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}` });
      const time = h('input.field', { type: 'time', value: `${pad(d0.getHours())}:${pad(d0.getMinutes())}` });
      const timeRow = h('div.ctl', h('div.label', 'Time'), time);
      timeRow.hidden = e.allDay;
      const saveBtn = h('button.btn.primary', { onclick: () => {
        e.title = title.value.trim();
        if (!e.title) { toast('Add a title'); return; }
        const [y, mo, da] = date.value.split('-').map(Number);
        const [hh, mm] = (time.value || '09:00').split(':').map(Number);
        if (!y) { toast('Pick a date'); return; }
        e.start = new Date(y, mo - 1, da, e.allDay ? 0 : hh, e.allDay ? 0 : mm).getTime();
        events = events.filter((x) => x.id !== e.id).concat(e);
        store();
        sel = new Date(e.start); month = new Date(sel); month.setDate(1);
        draw(); close();
      } }, ev ? 'Save' : 'Add event');
      const del = ev ? h('button.btn.danger', { onclick: async () => {
        if (!(await confirmBox('Delete this event?', '', { ok: 'Delete', danger: true }))) return;
        events = events.filter((x) => x.id !== e.id); store(); draw(); close();
      } }, 'Delete event') : null;
      box.append(h('div.grab'), h('div.sheet-title', ev ? 'Edit event' : 'New event'), h('div.sheet-body',
        title, h('div.ctl.row-ctl', h('span', 'All day'), toggle(e.allDay, (v) => { e.allDay = v; timeRow.hidden = v; })),
        h('div.ctl', h('div.label', 'Date'), date), timeRow,
        h('p.hint', 'You get a notification when an event starts, as long as Twin is open.'), saveBtn, del));
      if (!ev) setTimeout(() => title.focus(), 300);
    });
  }

  draw();
  return {};
}
