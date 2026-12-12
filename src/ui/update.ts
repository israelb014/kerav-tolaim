// Hebrew update dialog (desktop: restart into the downloaded version; Android: download + open the APK installer).
import type { UpdateOffer } from '../core/platform';

export function showUpdateDialog(u: UpdateOffer) {
  if (document.getElementById('kt-update')) return;
  const wrap = document.createElement('div');
  wrap.id = 'kt-update';
  wrap.setAttribute('dir', 'rtl');
  wrap.style.cssText = 'position:fixed;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;background:rgba(4,12,22,.6);font-family:Rubik,sans-serif';
  const box = document.createElement('div');
  box.style.cssText = 'background:linear-gradient(#24557d,#122c45);border:3px solid #5cc6ef;border-radius:20px;padding:24px 30px;color:#fff;text-align:center;max-width:420px;box-shadow:0 10px 40px #000a';
  const title = document.createElement('div');
  title.textContent = `גרסה חדשה זמינה (${u.version})`;
  title.style.cssText = 'font-weight:900;font-size:26px;margin-bottom:8px;color:#ffe08a';
  const text = document.createElement('div');
  text.textContent = u.kind === 'desktop' ? 'העדכון כבר הורד. להפעיל מחדש עכשיו?' : 'להוריד ולהתקין את הגרסה החדשה?';
  text.style.cssText = 'font-size:18px;margin-bottom:18px';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:12px;justify-content:center';
  const btn = (label: string, bg: string) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = `font:800 20px Rubik,sans-serif;padding:10px 22px;border-radius:14px;border:3px solid #0a1a2b;color:#fff;background:${bg};cursor:pointer`;
    b.onfocus = () => { b.style.outline = '4px solid #ffd23c'; };
    b.onblur = () => { b.style.outline = 'none'; };
    return b;
  };
  const yes = btn(u.kind === 'desktop' ? 'הפעל מחדש' : 'הורד ועדכן', 'linear-gradient(#ffcc4d,#f07a16)');
  const no = btn('אחר כך', 'linear-gradient(#55bdf0,#1c6aab)');
  const close = () => wrap.remove();
  yes.onclick = async () => {
    yes.disabled = true; yes.textContent = 'מוריד...';
    try { await u.apply(); text.textContent = 'ההתקנה נפתחה. אשרו את העדכון במסך של Android.'; yes.style.display = 'none'; no.textContent = 'סגור'; }
    catch { text.textContent = 'העדכון נכשל. ננסה שוב בפעם הבאה.'; yes.style.display = 'none'; no.textContent = 'סגור'; }
  };
  no.onclick = close;
  row.append(yes, no);
  box.append(title, text, row);
  wrap.append(box);
  // keyboard / remote: arrows move between the two buttons, Back closes
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { (document.activeElement === yes ? no : yes).focus(); e.preventDefault(); }
    if (e.key === 'Escape' || e.key === 'GoBack') close();
    e.stopPropagation();
  });
  document.body.append(wrap);
  yes.focus();
}
