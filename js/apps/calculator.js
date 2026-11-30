// Calculator: proper operator precedence (× ÷ before + −), no eval().
import { h, sfx, buzz } from '../util.js';

const OPS = { '+': 1, '−': 1, '×': 2, '÷': 2 };

function evaluate(tokens) {
  const out = [], ops = [];
  const apply = () => {
    const op = ops.pop(), b = out.pop(), a = out.pop();
    out.push(op === '+' ? a + b : op === '−' ? a - b : op === '×' ? a * b : a / b);
  };
  for (const t of tokens) {
    if (t in OPS) {
      while (ops.length && OPS[ops[ops.length - 1]] >= OPS[t]) apply();
      ops.push(t);
    } else out.push(parseFloat(t));
  }
  while (ops.length) apply();
  return out[0];
}
function fmt(n) {
  if (!isFinite(n)) return 'Error';
  if (n === 0) return '0';
  const a = Math.abs(n);
  if (a >= 1e15 || a < 1e-9) return n.toExponential(6).replace(/\.?0+e/, 'e');
  return String(Number(n.toPrecision(12)));
}
const group = (s) => {
  if (s === 'Error' || s.includes('e')) return s;
  const [i, f] = s.split('.');
  const neg = i.startsWith('-');
  const g = (neg ? i.slice(1) : i).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return (neg ? '-' : '') + g + (f !== undefined ? '.' + f : '');
};

export function open(ctx) {
  ctx.setDark(true);
  let tokens = ['0'], fresh = false;
  const expr = h('div.calc-expr');
  const disp = h('div.calc-disp', '0');
  const last = () => tokens[tokens.length - 1];
  const isNum = (t) => !(t in OPS);
  const show = () => {
    const cur = isNum(last()) ? last() : tokens[tokens.length - 2] || '0';
    const txt = group(cur);
    disp.textContent = txt;
    disp.style.fontSize = txt.length > 13 ? '38px' : txt.length > 9 ? '52px' : '';
    expr.textContent = tokens.length > 1 || fresh ? tokens.map((t) => (isNum(t) ? group(t) : ` ${t} `)).join('') : '';
    acBtn.textContent = tokens.length === 1 && last() === '0' ? 'AC' : 'C';
    for (const b of opBtns) b.classList.toggle('on', !isNum(last()) && b.dataset.op === last());
  };
  const input = (k) => {
    sfx.tap(); buzz(4);
    if (k >= '0' && k <= '9') {
      if (fresh) { tokens = ['0']; fresh = false; }
      if (!isNum(last())) tokens.push(k);
      else if (last() === '0') tokens[tokens.length - 1] = k;
      else if (last() === '-0') tokens[tokens.length - 1] = '-' + k;
      else if (last().replace(/[-.]/g, '').length < 15) tokens[tokens.length - 1] += k;
    } else if (k === '.') {
      if (fresh) { tokens = ['0']; fresh = false; }
      if (!isNum(last())) tokens.push('0.');
      else if (!last().includes('.')) tokens[tokens.length - 1] += '.';
    } else if (k in OPS) {
      fresh = false;
      if (isNum(last())) { if (last().endsWith('.')) tokens[tokens.length - 1] = last().slice(0, -1); tokens.push(k); }
      else tokens[tokens.length - 1] = k;
    } else if (k === '=') {
      if (!isNum(last())) tokens.pop();
      const r = fmt(evaluate(tokens));
      expr.textContent = tokens.map((t) => (isNum(t) ? group(t) : ` ${t} `)).join('') + ' =';
      tokens = [r === 'Error' ? '0' : r];
      fresh = true;
      disp.textContent = group(r);
      acBtn.textContent = 'AC';
      return;
    } else if (k === 'AC') {
      if (acBtn.textContent === 'C' && isNum(last()) && tokens.length > 1) tokens[tokens.length - 1] = '0';
      else tokens = ['0'];
      fresh = false;
    } else if (k === '±') {
      if (isNum(last())) tokens[tokens.length - 1] = last().startsWith('-') ? last().slice(1) : '-' + last();
    } else if (k === '%') {
      if (isNum(last())) tokens[tokens.length - 1] = fmt(parseFloat(last()) / 100);
    } else if (k === '⌫') {
      if (fresh) return;
      if (isNum(last())) {
        const s = last().slice(0, -1);
        tokens[tokens.length - 1] = s === '' || s === '-' ? '0' : s;
      } else tokens.pop();
    }
    show();
  };
  const btn = (k, cls = '') => h('button.ck' + cls, { 'data-op': k in OPS ? k : null, onpointerdown: (e) => { e.preventDefault(); input(k); } }, k);
  const acBtn = btn('AC', '.fn');
  const opBtns = [];
  const op = (k) => { const b = btn(k, '.op'); opBtns.push(b); return b; };
  const pad = h('div.calc-pad',
    acBtn, btn('±', '.fn'), btn('%', '.fn'), op('÷'),
    btn('7'), btn('8'), btn('9'), op('×'),
    btn('4'), btn('5'), btn('6'), op('−'),
    btn('1'), btn('2'), btn('3'), op('+'),
    btn('0', '.zero'), btn('.'), h('button.ck.op', { onpointerdown: (e) => { e.preventDefault(); input('='); } }, '='));
  const screen = h('div.calc', h('div.calc-top', expr, disp), pad);
  // Swipe left/right on the number to delete the last digit, like iOS.
  let sx = null;
  disp.addEventListener('pointerdown', (e) => { sx = e.clientX; });
  disp.addEventListener('pointerup', (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 30) input('⌫'); sx = null; });
  ctx.win.append(screen);
  const key = (e) => {
    const map = { '*': '×', x: '×', '/': '÷', '-': '−', '+': '+', Enter: '=', '=': '=', Backspace: '⌫', Escape: null, '%': '%', ',': '.', '.': '.', Delete: 'AC' };
    if (/^[0-9]$/.test(e.key)) input(e.key);
    else if (map[e.key]) { e.preventDefault(); input(map[e.key]); }
  };
  addEventListener('keydown', key);
  show();
  return { onClose: () => removeEventListener('keydown', key) };
}
