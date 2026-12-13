// Comments under an article. Signed-in readers can post and delete their own.
import { sb } from './api.js';
import { currentUser, openAuth } from './auth.js';
import { esc, timeAgo } from './ui.js';

export async function mountComments(box, articleId) {
  const nameOf = u => u?.user_metadata?.full_name || (u?.email || '').split('@')[0];

  async function load() {
    const user = await currentUser();
    const { data, error } = await sb.from('comments').select('id,author_name,body,created_at,user_id,status')
      .eq('article_id', articleId).order('created_at', { ascending: true }).limit(300);
    const list = error ? [] : data.filter(c => c.status === 'visible' || c.user_id === user?.id);
    box.innerHTML = `
      <h2 class="cm-title">Comments <span>${list.length}</span></h2>
      ${user ? `<form class="cm-form" id="cmForm">
          <label class="sr-only" for="cmBody">Your comment</label>
          <textarea id="cmBody" maxlength="2000" placeholder="Share your view, ${esc(nameOf(user))}…" required></textarea>
          <div class="row"><span class="muted" id="cmCount">0 / 2000</span><button class="btn" type="submit">Post comment</button></div>
          <p class="cm-msg" id="cmMsg" role="status"></p>
        </form>`
        : `<div class="cm-signin"><p>Sign in to join the conversation.</p><button class="btn" id="cmSignIn">Sign In / Join Free</button></div>`}
      <ul class="cm-list">${list.map(c => `
        <li data-id="${c.id}">
          <div class="cm-head"><span class="cm-avatar">${esc((c.author_name || '?')[0]).toUpperCase()}</span>
            <b>${esc(c.author_name)}</b><span class="muted">${timeAgo(c.created_at)}</span>
            ${c.status === 'hidden' ? '<span class="muted">(hidden by editors)</span>' : ''}
            ${user && c.user_id === user.id ? '<button class="linkbtn cm-del">Delete</button>' : ''}</div>
          <p>${esc(c.body).replace(/\n/g, '<br>')}</p>
        </li>`).join('') || '<li class="muted cm-empty">No comments yet — be the first.</li>'}</ul>
      <p class="muted cm-rules">Be respectful. Editors remove abuse, spam and personal attacks.</p>`;

    if (!user) { box.querySelector('#cmSignIn').onclick = () => openAuth('signin', 'Sign in or create a free account to comment.'); return; }
    const ta = box.querySelector('#cmBody');
    ta.oninput = () => (box.querySelector('#cmCount').textContent = `${ta.value.length} / 2000`);
    box.querySelector('#cmForm').onsubmit = async e => {
      e.preventDefault();
      const body = ta.value.trim();
      if (body.length < 2) return;
      const btn = e.target.querySelector('button'); btn.disabled = true;
      const { error } = await sb.from('comments').insert({ article_id: articleId, author_name: nameOf(user).slice(0, 60), body });
      btn.disabled = false;
      if (error) { box.querySelector('#cmMsg').textContent = error.message.includes('too fast') ? error.message : 'Could not post your comment. Please try again.'; return; }
      load();
    };
    box.querySelectorAll('.cm-del').forEach(b => (b.onclick = async () => {
      const li = b.closest('li');
      if (b.dataset.sure) { await sb.from('comments').delete().eq('id', +li.dataset.id); load(); }
      else { b.dataset.sure = 1; b.textContent = 'Tap again to delete'; }
    }));
  }
  document.addEventListener('gp-auth', load);
  sb.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') load(); });
  await load();
}
