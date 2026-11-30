// Camera: live preview, shutter, front/back switch, flash (torch) where supported.
// Opened from the lock screen it saves to the lock screen's account and only shows this session's shots.
import { h, sfx, buzz, reflow } from '../util.js';
import { addPhoto, photoURL } from '../store.js';
import { T, toast } from '../core.js';
import { ICON } from '../icons.js';

export async function open(ctx) {
  ctx.setDark(true);
  T.keepAwake = true;
  let facing = 'environment', stream = null, torch = false, busy = false, lastRec = null;
  const video = h('video.cam-video', { playsinline: true, muted: true, autoplay: true });
  video.muted = true;
  const msg = h('div.cam-msg');
  const flash = h('div.cam-flash');
  const thumb = h('button.cam-thumb', { 'aria-label': 'Last photo', onclick: () => {
    if (!lastRec || ctx.locked) return;
    T.openApp('photos', null, { args: { view: lastRec.id } });
  } });
  const shutter = h('button.cam-shutter', { 'aria-label': 'Take photo', onclick: shoot }, h('i'));
  const flip = h('button.cam-round', { 'aria-label': 'Switch camera', html: ICON.flip, onclick: () => { facing = facing === 'user' ? 'environment' : 'user'; start(); } });
  const torchBtn = h('button.cam-top-btn', { 'aria-label': 'Flash', html: ICON.torch, hidden: true, onclick: async () => {
    const tr = stream && stream.getVideoTracks()[0];
    if (!tr) return;
    torch = !torch;
    try { await tr.applyConstraints({ advanced: [{ torch }] }); } catch { torch = false; }
    torchBtn.classList.toggle('on', torch);
  } });
  const closeBtn = h('button.cam-top-btn', { 'aria-label': 'Close', html: ICON.x, onclick: () => ctx.close() });
  ctx.win.append(h('div.cam',
    h('div.cam-view', video, flash, msg),
    h('div.cam-top', torchBtn, h('span.cam-mode', ctx.locked ? 'Locked · Photo' : 'Photo'), closeBtn),
    h('div.cam-bar', thumb, shutter, flip)));

  function stop() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
  }
  async function start() {
    stop();
    msg.textContent = '';
    if (!window.isSecureContext) { msg.textContent = 'The camera only works on the https:// version of Twin (or on localhost).'; return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'This browser has no camera access.'; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      video.srcObject = stream;
      video.classList.toggle('mirror', facing === 'user');
      await video.play().catch(() => {});
      const tr = stream.getVideoTracks()[0];
      const caps = tr.getCapabilities ? tr.getCapabilities() : {};
      torchBtn.hidden = !caps.torch;
      torch = false;
      torchBtn.classList.remove('on');
    } catch (e) {
      msg.textContent = e && e.name === 'NotAllowedError' ? 'Camera permission was refused. Allow it in the browser’s site settings.'
        : e && e.name === 'NotFoundError' ? 'No camera found.' : 'The camera could not start.';
    }
  }
  async function shoot() {
    if (!stream || busy || !video.videoWidth) return;
    busy = true;
    sfx.shutter(); buzz(15);
    flash.classList.remove('go'); reflow(flash); flash.classList.add('go');
    const c = document.createElement('canvas');
    c.width = video.videoWidth; c.height = video.videoHeight;
    const g = c.getContext('2d');
    if (facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1); }
    g.drawImage(video, 0, 0);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
    try {
      lastRec = await addPhoto(ctx.owner, blob);
      const u = await photoURL(lastRec.id, true);
      thumb.style.backgroundImage = `url("${u}")`;
      thumb.classList.remove('pop'); reflow(thumb); thumb.classList.add('pop');
    } catch { toast('Could not save the photo'); }
    busy = false;
  }
  start();
  return { onClose: () => { stop(); T.keepAwake = false; } };
}
