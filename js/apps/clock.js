// Clock: world clock, stopwatch and timer. Stopwatch and timer keep running when the app is closed.
import { h, $, dur, sfx, buzz, hm, reflow } from '../util.js';
import { S, list } from '../store.js';
import { T, overlay, notify, segmented } from '../core.js';
import { ICON } from '../icons.js';

const CITIES = [
  ['Johannesburg', 'Africa/Johannesburg'], ['Cape Town', 'Africa/Johannesburg'], ['Durban', 'Africa/Johannesburg'], ['Windhoek', 'Africa/Windhoek'],
  ['Harare', 'Africa/Harare'], ['Lagos', 'Africa/Lagos'], ['Nairobi', 'Africa/Nairobi'], ['Cairo', 'Africa/Cairo'], ['Casablanca', 'Africa/Casablanca'],
  ['London', 'Europe/London'], ['Lisbon', 'Europe/Lisbon'], ['Paris', 'Europe/Paris'], ['Amsterdam', 'Europe/Amsterdam'], ['Berlin', 'Europe/Berlin'],
  ['Madrid', 'Europe/Madrid'], ['Rome', 'Europe/Rome'], ['Stockholm', 'Europe/Stockholm'], ['Athens', 'Europe/Athens'], ['Istanbul', 'Europe/Istanbul'],
  ['Moscow', 'Europe/Moscow'], ['Dubai', 'Asia/Dubai'], ['Riyadh', 'Asia/Riyadh'], ['Karachi', 'Asia/Karachi'], ['Mumbai', 'Asia/Kolkata'],
  ['Kathmandu', 'Asia/Kathmandu'], ['Dhaka', 'Asia/Dhaka'], ['Bangkok', 'Asia/Bangkok'], ['Jakarta', 'Asia/Jakarta'], ['Singapore', 'Asia/Singapore'],
  ['Hong Kong', 'Asia/Hong_Kong'], ['Beijing', 'Asia/Shanghai'], ['Manila', 'Asia/Manila'], ['Seoul', 'Asia/Seoul'], ['Tokyo', 'Asia/Tokyo'],
  ['Perth', 'Australia/Perth'], ['Sydney', 'Australia/Sydney'], ['Melbourne', 'Australia/Melbourne'], ['Auckland', 'Pacific/Auckland'], ['Honolulu', 'Pacific/Honolulu'],
  ['Los Angeles', 'America/Los_Angeles'], ['Vancouver', 'America/Vancouver'], ['Denver', 'America/Denver'], ['Chicago', 'America/Chicago'],
  ['Mexico City', 'America/Mexico_City'], ['Toronto', 'America/Toronto'], ['New York', 'America/New_York'], ['Bogotá', 'America/Bogota'],
  ['Lima', 'America/Lima'], ['São Paulo', 'America/Sao_Paulo'], ['Buenos Aires', 'America/Argentina/Buenos_Aires'], ['Reykjavik', 'Atlantic/Reykjavik'],
];

// Offset of a time zone from local time, in minutes.
function tzShift(tz, d = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d);
    const g = (t) => +parts.find((p) => p.type === t).value;
    const asUTC = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'));
    const localUTC = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
    return Math.round((asUTC - localUTC) / 60000);
  } catch { return 0; }
}

// ---------- Background state (module stays loaded) ----------
const sw = { running: false, start: 0, acc: 0, laps: [] };
const tm = { total: 0, endAt: 0, left: 0, state: 'idle', owner: null, ringing: false, ringTimer: 0 };
let tmCheck = 0;
const swElapsed = () => sw.acc + (sw.running ? Date.now() - sw.start : 0);
const tmLeft = () => (tm.state === 'run' ? Math.max(0, tm.endAt - Date.now()) : tm.left);

function startTimerWatch() {
  clearInterval(tmCheck);
  tmCheck = setInterval(() => {
    if (tm.state !== 'run') { clearInterval(tmCheck); return; }
    if (Date.now() >= tm.endAt) { clearInterval(tmCheck); timerDone(); }
  }, 250);
}
function timerDone() {
  tm.state = 'idle';
  tm.left = 0;
  tm.ringing = true;
  notify({ app: 'clock', title: 'Timer', body: 'Time’s up', owner: tm.owner });
  let n = 0;
  const ring = () => { if (!tm.ringing || n++ > 8) { tm.ringing = false; return; } sfx.alarm(); buzz([200, 100, 200]); tm.ringTimer = setTimeout(ring, 1300); };
  ring();
  T.ev.dispatchEvent(new CustomEvent('timer-done'));
}
const stopRing = () => { tm.ringing = false; clearTimeout(tm.ringTimer); };

export async function open(ctx) {
  let tab = (ctx.args && ctx.args.tab) || (tm.state !== 'idle' || tm.ringing ? 'timer' : sw.running ? 'stopwatch' : 'world');
  let iv = 0;
  const page = ctx.nav.push({ title: 'Clock', large: false }, () => {});
  const content = h('div.clock-body');
  const tabs = h('div.clock-tabs');
  page.body.append(content);
  page.el.append(tabs);

  const show = (t) => {
    tab = t;
    clearInterval(iv);
    tabs.replaceChildren(segmented([['world', 'World'], ['stopwatch', 'Stopwatch'], ['timer', 'Timer']], t, show));
    content.replaceChildren();
    page.setTitle({ world: 'World Clock', stopwatch: 'Stopwatch', timer: 'Timer' }[t]);
    page.setRight(t === 'world' ? h('button.nb-icon', { 'aria-label': 'Add city', html: ICON.plus, onclick: addCity }) : null);
    ({ world, stopwatch, timer })[t]();
  };

  // ---- World ----
  let cities = await list.get('cities', ctx.owner);
  function world() {
    const draw = () => {
      const now = new Date(), h24 = ctx.profile.lock.h24;
      content.replaceChildren(h('div.wc-local', h('div.wc-big', hm(now, h24, true)), h('div.wc-sub', 'Local time · ' + now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }))));
      const box = h('div.group');
      for (const [name, tz] of cities) {
        const shift = tzShift(tz, now);
        const there = new Date(now.getTime() + shift * 60000);
        const dayDiff = Math.round((new Date(there.toDateString()) - new Date(now.toDateString())) / 86400000);
        const day = dayDiff === 0 ? 'Today' : dayDiff > 0 ? 'Tomorrow' : 'Yesterday';
        const hrs = shift / 60;
        const off = shift === 0 ? 'same time' : `${hrs > 0 ? '+' : '−'}${Math.abs(hrs) % 1 ? Math.abs(hrs).toFixed(1) : Math.abs(hrs)} h`;
        const row = h('div.row.wc-row', h('div.row-label', h('small', `${day}, ${off}`), name), h('div.wc-time', hm(there, h24)),
          h('button.wc-del', { 'aria-label': 'Remove', html: ICON.x, onclick: () => { cities = cities.filter((c) => c[0] !== name); list.set('cities', cities, ctx.owner); draw(); } }));
        box.append(row);
      }
      if (cities.length) content.append(box);
      else content.append(h('p.hint.center', 'Tap + to add cities.'));
    };
    draw();
    iv = setInterval(() => { if (!content.querySelector('.wc-del:focus')) draw(); }, 1000);
  }
  function addCity() {
    overlay((box, close) => {
      const q = h('input.search', { type: 'search', placeholder: 'Search cities' });
      const res = h('div.group.scroll');
      const draw = () => {
        const s = q.value.trim().toLowerCase();
        res.replaceChildren(...CITIES.filter(([n]) => n.toLowerCase().includes(s) && !cities.some((c) => c[0] === n)).map(([n, tz]) =>
          h('button.row', { onclick: () => { cities.push([n, tz]); list.set('cities', cities, ctx.owner); close(); show('world'); } }, h('span.row-label', n), h('small.muted', tz.split('/').pop().replace(/_/g, ' ')))));
      };
      q.addEventListener('input', draw);
      box.append(h('div.grab'), h('div.sheet-title', 'Add city'), h('div.sheet-body', q, res));
      draw();
      setTimeout(() => q.focus(), 300);
    });
  }

  // ---- Stopwatch ----
  function stopwatch() {
    const disp = h('div.sw-disp');
    const lapsEl = h('div.group.laps');
    const left = h('button.round-btn');
    const right = h('button.round-btn');
    const draw = () => {
      disp.textContent = dur(swElapsed());
      left.textContent = sw.running ? 'Lap' : 'Reset';
      left.disabled = !sw.running && !swElapsed();
      right.textContent = sw.running ? 'Stop' : 'Start';
      right.className = 'round-btn ' + (sw.running ? 'red' : 'green');
    };
    const drawLaps = () => {
      lapsEl.replaceChildren();
      const all = sw.laps.slice();
      if (sw.running || swElapsed()) all.push(swElapsed() - sw.laps.reduce((a, b) => a + b, 0));
      if (!all.length) { lapsEl.hidden = true; return; }
      lapsEl.hidden = false;
      const done = sw.laps;
      const best = done.length > 1 ? Math.min(...done) : null, worst = done.length > 1 ? Math.max(...done) : null;
      for (let i = all.length - 1; i >= 0; i--) {
        const v = all[i];
        const cls = i < done.length ? (v === best ? '.best' : v === worst ? '.worst' : '') : '';
        lapsEl.append(h('div.row.lap' + cls, h('span.row-label', `Lap ${i + 1}`), h('span.mono', dur(v))));
      }
    };
    left.onclick = () => {
      sfx.tap();
      if (sw.running) sw.laps.push(swElapsed() - sw.laps.reduce((a, b) => a + b, 0));
      else { sw.acc = 0; sw.laps = []; }
      draw(); drawLaps();
    };
    right.onclick = () => {
      sfx.tap();
      if (sw.running) { sw.acc += Date.now() - sw.start; sw.running = false; }
      else { sw.start = Date.now(); sw.running = true; }
      draw(); drawLaps();
    };
    content.append(disp, h('div.btn-row', left, right), lapsEl);
    draw(); drawLaps();
    iv = setInterval(() => { draw(); const cur = lapsEl.firstChild; if (cur && sw.running) cur.lastChild.textContent = dur(swElapsed() - sw.laps.reduce((a, b) => a + b, 0)); }, 47);
  }

  // ---- Timer ----
  let pick = { h: 0, m: 5, s: 0 };
  function timer() {
    if (tm.ringing) {
      content.append(h('div.tm-ring', h('div.tm-big', 'Time’s up'), h('button.round-btn.red.wide', { onclick: () => { stopRing(); show('timer'); } }, 'Stop')));
      return;
    }
    if (tm.state === 'idle') {
      const wheel = (max, key, label) => {
        const list = h('div.wheel-list', Array.from({ length: max + 1 }, (_, i) => h('div.wheel-item', String(i))));
        let t = 0;
        list.addEventListener('scroll', () => { clearTimeout(t); t = setTimeout(() => { pick[key] = Math.round(list.scrollTop / 40); }, 80); }, { passive: true });
        setTimeout(() => { list.scrollTop = pick[key] * 40; }, 0);
        return h('div.wheel', list, h('span.wheel-label', label));
      };
      const presets = h('div.chips.center', [1, 3, 5, 10, 15, 30].map((m) => h('button.chip', { onclick: () => { pick = { h: 0, m, s: 0 }; start(); } }, `${m} min`)));
      const go = h('button.round-btn.green', { onclick: start }, 'Start');
      content.append(h('div.wheels', h('div.wheel-band'), wheel(23, 'h', 'hours'), wheel(59, 'm', 'min'), wheel(59, 's', 'sec')), presets, h('div.btn-row.center', go));
      return;
    }
    const R = 120, C = 2 * Math.PI * R;
    const ring = h('div.tm-progress', { html: `<svg viewBox='0 0 260 260'><circle cx='130' cy='130' r='${R}' class='tm-track'/><circle cx='130' cy='130' r='${R}' class='tm-bar' stroke-dasharray='${C}' transform='rotate(-90 130 130)'/></svg>` });
    const big = h('div.tm-left');
    ring.append(big);
    const end = h('div.tm-end');
    const cancel = h('button.round-btn', { onclick: () => { tm.state = 'idle'; clearInterval(tmCheck); show('timer'); } }, 'Cancel');
    const pause = h('button.round-btn');
    pause.onclick = () => {
      sfx.tap();
      if (tm.state === 'run') { tm.left = tmLeft(); tm.state = 'pause'; clearInterval(tmCheck); }
      else { tm.endAt = Date.now() + tm.left; tm.state = 'run'; startTimerWatch(); }
      draw();
    };
    const draw = () => {
      const left = tmLeft();
      big.textContent = dur(left + 999, false);
      const bar = ring.querySelector('.tm-bar');
      if (bar) bar.style.strokeDashoffset = String(C * (1 - left / tm.total));
      pause.textContent = tm.state === 'run' ? 'Pause' : 'Resume';
      pause.className = 'round-btn ' + (tm.state === 'run' ? 'orange' : 'green');
      end.textContent = tm.state === 'run' ? '🔔 ' + hm(new Date(tm.endAt), ctx.profile.lock.h24) : 'Paused';
    };
    content.append(ring, end, h('div.btn-row', cancel, pause));
    draw();
    iv = setInterval(draw, 200);
  }
  function start() {
    const total = (pick.h * 3600 + pick.m * 60 + pick.s) * 1000;
    if (!total) return;
    sfx.tap();
    tm.total = total; tm.endAt = Date.now() + total; tm.state = 'run'; tm.owner = ctx.owner;
    startTimerWatch();
    show('timer');
  }
  const onDone = () => { if (tab === 'timer') show('timer'); };
  T.ev.addEventListener('timer-done', onDone);

  show(tab);
  return { onClose: () => { clearInterval(iv); T.ev.removeEventListener('timer-done', onDone); } };
}
