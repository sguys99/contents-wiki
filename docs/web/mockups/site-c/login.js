// 로그인 흉내: 실제 암호화(W6)는 7-5 명세에서. id admin / pw vanaplace면 홈으로.
// 5회 실패 시 30초 잠금. 잠금 상태는 새로 고침해도 남도록 localStorage에 둔다.
const FAIL_KEY = 'vp-c-login-fail';
const MAX = 5;
const LOCK_MS = 30_000;
const form = document.getElementById('login-form');
const msg = document.getElementById('login-msg');
const btn = document.getElementById('login-btn');
const uid = document.getElementById('uid');
const pw = document.getElementById('pw');
let timer = null;

const state = () => { try { return JSON.parse(localStorage.getItem(FAIL_KEY)) || { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
const save = (s) => { try { localStorage.setItem(FAIL_KEY, JSON.stringify(s)); } catch {} };

function lockTick() {
  const s = state();
  const left = Math.ceil((s.until - Date.now()) / 1000);
  if (left > 0) {
    btn.disabled = true;
    msg.className = 'login-msg is-lock';
    msg.textContent = `5번 틀려 잠시 잠갔습니다. ${left}초 뒤에 다시 시도할 수 있습니다.`;
    return true;
  }
  if (s.until) save({ n: 0, until: 0 });
  btn.disabled = false;
  if (msg.classList.contains('is-lock')) { msg.className = 'login-msg'; msg.textContent = ''; }
  clearInterval(timer); timer = null;
  return false;
}
function startLock() {
  lockTick();
  clearInterval(timer);
  timer = setInterval(lockTick, 1000);
}
if (state().until > Date.now()) startLock();

form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (state().until > Date.now()) { startLock(); return; }
  if (!uid.value.trim() || !pw.value) {
    msg.className = 'login-msg';
    msg.textContent = !uid.value.trim() ? '아이디를 입력해 주세요.' : '비밀번호를 입력해 주세요.';
    (!uid.value.trim() ? uid : pw).focus();
    return;
  }
  if (uid.value.trim() === 'admin' && pw.value === 'vanaplace') {
    save({ n: 0, until: 0 });
    const remember = document.getElementById('remember').checked;
    const token = JSON.stringify({ at: Date.now(), until: remember ? Date.now() + 7 * 864e5 : null });
    try { (remember ? localStorage : sessionStorage).setItem('vp-c-auth', token); } catch {}
    btn.disabled = true;
    btn.textContent = '여는 중';
    location.href = 'home.html';
    return;
  }
  const s = state();
  s.n += 1;
  if (s.n >= MAX) { s.until = Date.now() + LOCK_MS; save(s); pw.value = ''; startLock(); return; }
  save(s);
  msg.className = 'login-msg';
  const left = MAX - s.n;
  msg.textContent = `아이디 또는 비밀번호가 맞지 않습니다. ${left}번 더 틀리면 30초 동안 잠깁니다.`;
  pw.value = '';
  pw.focus();
});
