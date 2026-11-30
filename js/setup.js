// setup.js: the "new phone" setup flow, for the first account and for added accounts.
import { h, $, reflow, sfx, buzz } from './util.js';
import { newProfile, setPin, pinInUse, front, photos, deletePhoto } from './store.js';
import { T, refreshStatus, toggle, toast } from './core.js';
import { wallChooser } from './editor.js';
import { makeFace, FONTS } from './lock.js';
import { paintWall, wallIsLight } from './wallpapers.js';
import { ICON } from './icons.js';

const HELLOS = ['Hello', 'Sawubona', 'Molo', 'Hallo', 'Dumela', 'Hola', 'Bonjour', 'Ciao', 'こんにちは', 'Olá', '안녕하세요', 'Hej'];

export function runSetup({ first = false } = {}) {
  return new Promise((resolve) => {
    const root = $('#setup');
    const p = newProfile();
    let code = '', len = 4, confirmCode = null;
    let helloTimer = 0, keyHandler = null;
    T.setupActive = true;
    refreshStatus();
    root.replaceChildren();
    root.classList.add('active');

    const finish = (val) => {
      clearInterval(helloTimer);
      if (keyHandler) removeEventListener('keydown', keyHandler);
      root.classList.remove('active');
      setTimeout(() => root.replaceChildren(), 450);
      T.setupActive = false;
      refreshStatus();
      if (!val) photos(p.id).then((rs) => rs.forEach((r) => deletePhoto(r.id))).catch(() => {});
      resolve(val);
    };

    const step = (content, { dark = true } = {}) => {
      const el = h('div.su-step' + (dark ? '' : '.light'), content);
      const old = root.querySelector('.su-step');
      root.append(el);
      reflow(el);
      el.classList.add('in');
      if (old) { old.classList.add('out'); setTimeout(() => old.remove(), 450); }
      if (keyHandler) { removeEventListener('keydown', keyHandler); keyHandler = null; }
      clearInterval(helloTimer);
      return el;
    };
    const cancelBtn = () => (first ? null : h('button.su-cancel', { onclick: () => finish(null) }, 'Cancel'));

    // 0. Hello
    function hello() {
      const word = h('div.su-hello', HELLOS[0]);
      let i = 0;
      step([h('div.su-bg'), cancelBtn(), h('div.su-center', word,
        h('p.su-sub', first ? 'Welcome to your new phone.' : 'Let’s set up a new account on this phone.')),
        h('button.su-go', { onclick: name }, h('span', 'Get started'), h('span.gi', { html: ICON.chev }))]);
      helloTimer = setInterval(() => {
        i = (i + 1) % HELLOS.length;
        word.classList.add('swap');
        setTimeout(() => { word.textContent = HELLOS[i]; word.classList.remove('swap'); }, 380);
      }, 1900);
    }

    // 1. Name (+ phone name, + hidden option)
    function name() {
      const nameIn = h('input.su-input', { placeholder: 'Your name', value: p.name, maxlength: 24, autocomplete: 'off', enterkeyhint: 'next' });
      const devIn = first ? h('input.su-input', { placeholder: 'Phone name', value: p.sys.deviceName, maxlength: 24, autocomplete: 'off' }) : null;
      const hideRow = first ? null : h('div.su-opt',
        h('div', h('b', 'Hidden account'), h('small', 'Not listed anywhere. You open it by typing its passcode on the lock screen.')),
        toggle(p.hidden, (v) => { p.hidden = v; }));
      const next = () => {
        p.name = nameIn.value.trim();
        if (!p.name) { nameIn.focus(); toast('Type a name'); return; }
        if (devIn) p.sys.deviceName = devIn.value.trim() || 'Twin';
        if (p.hidden && !(front() && front().pin)) {
          toast('The main account needs a passcode first. You type the hidden account’s passcode on its keypad.', 4200);
          return;
        }
        look();
      };
      nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') next(); });
      step([h('div.su-bg'), cancelBtn(), h('div.su-form',
        h('h1', first ? 'Who’s this phone for?' : 'New account'),
        h('p.su-sub', first ? 'This name is shown on your account and in Settings.' : 'Everything in it is separate: wallpaper, apps, photos, notes and passcode.'),
        nameIn, devIn, hideRow),
        h('button.su-go', { onclick: next }, h('span', 'Continue'), h('span.gi', { html: ICON.chev }))]);
      setTimeout(() => nameIn.focus(), 350);
    }

    // 2. Look: wallpaper + clock font, with a live preview
    function look() {
      const wall = h('div.wall', h('div.wall-fill'));
      const face = makeFace();
      const phone = h('div.su-phone', wall, h('div.lock-face', face.el));
      const redraw = () => {
        paintWall(wall, p.lock.wallpaper, { dim: p.lock.dim });
        face.render(p.lock);
      };
      const fonts = h('div.strip.center');
      const drawFonts = () => fonts.replaceChildren(...FONTS.map((f) => h('button.fchoice.f-' + f.id + (f.id === p.lock.font ? '.on' : ''),
        { onclick: () => { p.lock.font = f.id; drawFonts(); redraw(); } }, h('b', '12'), h('small', f.name))));
      drawFonts();
      const chooser = wallChooser(p.id, p.lock.wallpaper, (w) => {
        p.lock.wallpaper = w;
        p.lock.color = wallIsLight(w) ? '#1c1c1e' : '#ffffff';
        redraw();
      });
      step([h('div.su-bg'), cancelBtn(), h('div.su-form.wide',
        h('h1', 'Make it yours'),
        h('p.su-sub', 'Pick a lock screen. You can change everything later: long-press the lock screen.'),
        phone, h('div.su-pickers', chooser, fonts)),
        h('button.su-go', { onclick: passcode }, h('span', 'Continue'), h('span.gi', { html: ICON.chev }))]);
      redraw();
    }

    // 3. Passcode
    function passcode() {
      code = ''; confirmCode = null;
      const title = h('h1', 'Create a passcode');
      const sub = h('p.su-sub', p.hidden ? 'A hidden account needs a passcode: it’s the only way in.' : 'You’ll type it on the lock screen. Different accounts need different passcodes.');
      const dots = h('div.kp-dots.su-dots');
      const drawDots = () => dots.replaceChildren(...Array.from({ length: len }, (_, i) => h('i' + (i < code.length ? '.on' : ''))));
      const lenBtn = h('button.link', { onclick: () => { len = len === 4 ? 6 : 4; code = ''; confirmCode = null; title.textContent = 'Create a passcode'; lenBtn.textContent = len === 4 ? 'Use 6 digits' : 'Use 4 digits'; drawDots(); } }, 'Use 6 digits');
      const press = (d) => {
        if (code.length >= len) return;
        code += d; sfx.key(); buzz(6); drawDots();
        if (code.length < len) return;
        setTimeout(() => {
          if (confirmCode === null) {
            if (pinInUse(code)) { toast('Another account already uses that passcode'); shake(); return; }
            confirmCode = code; code = ''; title.textContent = 'Confirm passcode'; drawDots();
          } else if (code === confirmCode) {
            setPin(p, code); done();
          } else {
            toast('Passcodes didn’t match. Try again.');
            confirmCode = null; title.textContent = 'Create a passcode'; shake();
          }
        }, 160);
      };
      const shake = () => { sfx.wrong(); buzz([40, 40, 40]); dots.classList.remove('shake'); reflow(dots); dots.classList.add('shake'); setTimeout(() => { code = ''; drawDots(); }, 380); };
      const keys = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ']];
      const key = (d, l) => h('button.kp-key', { onpointerdown: (e) => { e.preventDefault(); press(d); } }, h('b', d), h('small', l || ' '));
      const back = () => { code = code.slice(0, -1); drawDots(); };
      const grid = h('div.kp-grid',
        keys.map(([d, l]) => key(d, l)),
        h('span'), key('0', '+'),
        h('button.kp-key.kp-fn', { 'aria-label': 'Delete', html: ICON.del, onpointerdown: (e) => { e.preventDefault(); back(); } }));
      const skip = p.hidden ? null : h('button.link', { onclick: () => { setPin(p, null); done(); } }, 'Skip: no passcode');
      step([h('div.su-bg'), cancelBtn(), h('div.su-pin', title, sub, dots, grid, h('div.su-pin-foot', lenBtn, skip))]);
      drawDots();
      keyHandler = (e) => {
        if (/^[0-9]$/.test(e.key)) press(e.key);
        else if (e.key === 'Backspace') back();
      };
      addEventListener('keydown', keyHandler);
    }

    // 4. Done
    function done() {
      step([h('div.su-bg'), h('div.su-center',
        h('div.su-check', { html: ICON.ok }),
        h('h1', `Welcome, ${p.name}`),
        h('p.su-sub', p.hidden ? 'Your hidden account is ready. Remember its passcode: it isn’t shown anywhere.' : 'Your new phone is ready.')),
        h('button.su-go', { onclick: () => finish(p) }, h('span', 'Start'), h('span.gi', { html: ICON.chev }))]);
    }

    hello();
  });
}
