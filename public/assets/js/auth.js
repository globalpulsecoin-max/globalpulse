// Reader accounts: Sign In / Join Free buttons, sign-in popup, saved stories
import { sb } from './api.js';

const esc = (s = '') => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = s => document.querySelector(s);

export async function currentUser() {
  const { data: { session } } = await sb.auth.getSession();
  return session?.user || null;
}
const nameOf = u => u?.user_metadata?.full_name || (u?.email || '').split('@')[0];

// Header buttons (called by mountChrome)
export async function mountAuthButtons(slot) {
  const render = u => {
    slot.innerHTML = u
      ? `<div class="acct"><button class="avatar" id="acctBtn" aria-label="Your account">${esc(nameOf(u)[0] || '?').toUpperCase()}</button>
           <div class="acct-menu" id="acctMenu" hidden>
             <div class="acct-name">${esc(nameOf(u))}<small>${esc(u.email)}</small></div>
             <a href="/admin/" id="adminLink" hidden>⚙ Admin panel</a>
             <a href="/profile">My saved stories</a>
             <button id="signOut">Sign out</button>
           </div></div>`
      : `<button class="btn-signin" id="signInBtn">Sign In</button><button class="btn-join" id="joinBtn">Join Free</button>`;
    if (u) {
      $('#acctBtn').onclick = e => { e.stopPropagation(); $('#acctMenu').hidden = !$('#acctMenu').hidden; };
      document.addEventListener('click', () => { const m = $('#acctMenu'); if (m) m.hidden = true; });
      $('#signOut').onclick = async () => { await sb.auth.signOut(); location.reload(); };
      sb.rpc('is_admin').then(({ data }) => { if (data === true && $('#adminLink')) $('#adminLink').hidden = false; }).catch(() => {});
    } else {
      $('#signInBtn').onclick = () => openAuth('signin');
      $('#joinBtn').onclick = () => openAuth('join');
    }
  };
  render(await currentUser());
  sb.auth.onAuthStateChange((_e, session) => render(session?.user || null));
}

// Sign-in / Join popup
export function openAuth(mode = 'signin', note = '') {
  $('#authModal')?.remove();
  const m = document.createElement('div');
  m.id = 'authModal'; m.className = 'modal-bg';
  m.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-labelledby="authTitle">
    <button class="modal-x" aria-label="Close">×</button>
    <img src="/assets/img/logo-light.png" alt="GlobalPulse" style="height:34px;margin-bottom:14px">
    <div class="auth-tabs"><button data-m="signin">Sign In</button><button data-m="join">Join Free</button></div>
    <h2 id="authTitle"></h2>
    ${note ? `<p class="auth-note">${esc(note)}</p>` : ''}
    <form id="authForm">
      <div id="nameRow"><label for="aName">Your name</label><input id="aName" autocomplete="name"></div>
      <label for="aEmail">Email</label><input id="aEmail" type="email" required autocomplete="email">
      <label for="aPass">Password</label><input id="aPass" type="password" required minlength="8" autocomplete="current-password">
      <button class="btn" type="submit" id="aGo" style="width:100%;justify-content:center;margin-top:18px"></button>
    </form>
    <button class="linkbtn" id="aForgot">Forgot password?</button>
    <p class="auth-msg" id="aMsg" role="status"></p>
    <p class="auth-fine">Free account: save stories to read later. We never share your email.</p>
  </div>`;
  document.body.append(m);
  const set = md => {
    mode = md;
    m.querySelectorAll('.auth-tabs button').forEach(b => b.classList.toggle('on', b.dataset.m === md));
    $('#authTitle').textContent = md === 'join' ? 'Create your free account' : 'Welcome back';
    $('#aGo').textContent = md === 'join' ? 'Join Free' : 'Sign In';
    $('#nameRow').style.display = md === 'join' ? 'block' : 'none';
    $('#aPass').autocomplete = md === 'join' ? 'new-password' : 'current-password';
    $('#aForgot').style.display = md === 'join' ? 'none' : 'inline';
    $('#aMsg').textContent = '';
  };
  set(mode);
  const close = () => m.remove();
  m.querySelector('.modal-x').onclick = close;
  m.onclick = e => { if (e.target === m) close(); };
  document.addEventListener('keydown', function k(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', k); } });
  m.querySelectorAll('.auth-tabs button').forEach(b => (b.onclick = () => set(b.dataset.m)));
  setTimeout(() => $('#aEmail').focus(), 50);

  $('#aForgot').onclick = async () => {
    const email = $('#aEmail').value.trim();
    if (!email) { $('#aMsg').textContent = 'Type your email above first.'; return; }
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/profile` });
    $('#aMsg').textContent = error ? error.message : 'Check your email for a link to set a new password.';
  };

  $('#authForm').onsubmit = async e => {
    e.preventDefault();
    const email = $('#aEmail').value.trim(), password = $('#aPass').value;
    const btn = $('#aGo'); btn.disabled = true;
    try {
      if (mode === 'join') {
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name: $('#aName').value.trim() }, emailRedirectTo: `${location.origin}/profile` } });
        if (error) throw error;
        if (!data.session) { $('#aMsg').textContent = 'Almost done — open the confirmation email we sent you, then sign in.'; return; }
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      close();
      document.dispatchEvent(new CustomEvent('gp-auth'));
    } catch (err) {
      $('#aMsg').textContent = /Invalid login/i.test(err.message) ? 'Wrong email or password.' : err.message;
    } finally { btn.disabled = false; }
  };
}

// Save-story button on article pages
export async function mountSaveButton(btn) {
  const id = +btn.dataset.id;
  const paint = on => { btn.textContent = on ? '✓ Saved' : '☆ Save story'; btn.classList.toggle('on', on); };
  const check = async () => {
    const u = await currentUser();
    if (!u) return paint(false);
    const { data } = await sb.from('bookmarks').select('article_id').eq('article_id', id).maybeSingle();
    paint(!!data);
  };
  await check();
  document.addEventListener('gp-auth', check);
  btn.onclick = async () => {
    const u = await currentUser();
    if (!u) return openAuth('join', 'Create a free account to save stories and read them later.');
    if (btn.classList.contains('on')) { await sb.from('bookmarks').delete().eq('article_id', id); paint(false); }
    else { const { error } = await sb.from('bookmarks').insert({ article_id: id }); if (!error) paint(true); }
  };
}
