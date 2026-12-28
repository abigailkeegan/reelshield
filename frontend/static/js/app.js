let spoilerMode = false, debounce = null, currentTmdbId = null, selectedStar = null;
let currentMovie = null, currentWarningData = null, currentPrediction = null;
let chatHistory = [];  // kept in this browser only
const SEV  = {0:'None',1:'Mild',2:'Moderate',3:'Severe'};
const CATS = {
  violence_gore:'Violence and gore', self_harm_suicide:'Self-harm and suicide',
  miscarriage_pregnancy_loss:'Miscarriage and pregnancy loss',
  sexual_content_nudity:'Sexual content and nudity', animal_abuse:'Animal abuse',
  substances:'Substance use', language:'Language',
  horror_intensity:'Horror and intensity'
};
// Short names for the sentence under a film's title.
const IN_SENTENCE = {
  violence_gore:'violence', self_harm_suicide:'self-harm or suicide',
  miscarriage_pregnancy_loss:'pregnancy loss', sexual_content_nudity:'sexual content',
  animal_abuse:'animal abuse', substances:'substance use', language:'strong language',
  horror_intensity:'horror'
};

function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function announce(m){const r=document.getElementById('live');r.textContent='';setTimeout(()=>r.textContent=m,50);}
const count   = (n, thing) => `${n} ${thing}${n === 1 ? '' : 's'}`;
const listOf  = (a, word = 'and') => a.length < 2 ? a.join('') : a.length === 2 ? a.join(` ${word} `) : `${a.slice(0, -1).join(', ')}, ${word} ${a.at(-1)}`;
const poster  = f => f.poster ? `<img src="${esc(f.poster)}" alt="" loading="lazy">` : '<span class="no-poster">No poster</span>';
const filmTile = (f, extra = '') => `<button class="film" onclick="loadMovie(${f.tmdb_id})">${poster(f)}` +
  `<span class="film-name">${esc(f.title || 'Unknown')}</span><small>${esc(f.year || '')}</small>${extra}</button>`;
const filmList = films => films.map(f => `<div role="listitem">${filmTile(f)}</div>`).join('');

// ── Auth ──────────────────────────────────────────────────────
let currentUser = null;

async function checkAuth() {
  const res  = await fetch('/api/me');
  const data = await res.json();
  if (data.logged_in) {
    currentUser = data.username;
    showLoggedIn(data.username);
  }
}

function showLoggedIn(username) {
  document.getElementById('authStatus').innerHTML = `Logged in as <strong>${esc(username)}</strong>`;
  document.getElementById('authForm').style.display   = 'none';
  document.getElementById('authLogout').style.display = 'block';
  updateReviewForm();
  loadWatchlist();
  // Sync server-side sensitivities to local
  fetch('/api/profile/sensitivities').then(r=>r.json()).then(d=>{
    if (d.ok && d.sensitivities.length) {
      localSensitivities = known(d.sensitivities);
      localStorage.setItem('sensitivities', JSON.stringify(localSensitivities));
      showFilterCount();
    }
  });
}

function showLoggedOut() {
  currentUser = null;
  document.getElementById('authStatus').textContent   = 'Not logged in';
  document.getElementById('authForm').style.display   = 'flex';
  document.getElementById('authLogout').style.display = 'none';
  document.getElementById('watchlistSection').style.display = 'none';
  document.getElementById('wlBtn').style.display = 'none';
  updateReviewForm();
}

async function doLogin() {
  const username = document.getElementById('authUser').value.trim();
  const password = document.getElementById('authPass').value.trim();
  const msg      = document.getElementById('authMsg');
  if (!username || !password) { msg.textContent = 'Enter username and password.'; return; }
  const res  = await fetch('/api/login', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({username, password})});
  const data = await res.json();
  if (data.ok) {
    currentUser = data.username;
    showLoggedIn(data.username);
    document.getElementById('authUser').value = '';
    document.getElementById('authPass').value = '';
    msg.textContent = '';
  } else {
    msg.textContent = data.error;
  }
}

async function doRegister() {
  const username = document.getElementById('authUser').value.trim();
  const password = document.getElementById('authPass').value.trim();
  const msg      = document.getElementById('authMsg');
  if (!username || !password) { msg.textContent = 'Enter username and password.'; return; }
  const res  = await fetch('/api/register', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({username, password})});
  const data = await res.json();
  if (data.ok) {
    currentUser = data.username;
    showLoggedIn(data.username);
    document.getElementById('authUser').value = '';
    document.getElementById('authPass').value = '';
    msg.textContent = '';
  } else {
    msg.textContent = data.error;
  }
}

async function doLogout() {
  await fetch('/api/logout', {method:'POST'});
  showLoggedOut();
}

function updateReviewForm() {
  const inner = document.getElementById('reviewFormInner');
  const note  = document.getElementById('reviewLoginNote');
  if (currentUser) {
    inner.style.display = 'block';
    note.style.display  = 'none';
  } else {
    inner.style.display = 'none';
    note.style.display  = 'block';
  }
}

// ── Search ────────────────────────────────────────────────────
let pendingGenreNote = null;

document.getElementById('searchInput').addEventListener('input', e => {
  clearTimeout(debounce);
  const q        = e.target.value.trim();
  const genre_id = document.getElementById('genreSelect').value;
  if (q.length < 2) { document.getElementById('searchResults').innerHTML=''; document.getElementById('searchStatus').textContent=''; return; }
  document.getElementById('searchStatus').textContent = 'Searching...';
  const params = genre_id ? {query: q, genre_id} : {query: q};
  debounce = setTimeout(() => doSearch(params), 350);
});

function onGenreChange() {
  const genre_id = document.getElementById('genreSelect').value;
  const query    = document.getElementById('searchInput').value.trim();
  document.getElementById('searchResults').innerHTML = '';
  if (!genre_id) { document.getElementById('searchStatus').textContent = ''; return; }
  const label = document.getElementById('genreSelect').options[document.getElementById('genreSelect').selectedIndex].text;
  document.getElementById('searchStatus').textContent = query ? `Searching for "${query}" in ${label}...` : `Browsing ${label}...`;
  clearTimeout(debounce);
  const params = query ? {query, genre_id} : {genre_id};
  debounce = setTimeout(() => doSearch(params), 200);
}

async function doSearch(params) {
  const res  = await fetch('/api/search', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(params)});
  const data = await res.json();
  if (!res.ok) { document.getElementById('searchStatus').textContent = data.error || 'Search failed. Please try again.'; return; }
  const results = data.results || data; // backwards compat if plain array
  pendingGenreNote = data.genre_note || null;
  document.getElementById('searchStatus').textContent = results.length ? '' : data.empty_note || 'No films found. Check the spelling or try another title.';
  document.getElementById('searchResults').innerHTML = results.map(r => filmTile(r)).join('');
}

// ── Load movie ────────────────────────────────────────────────
async function loadMovie(id) {
  currentTmdbId = id;
  document.getElementById('searchResults').innerHTML = '';
  document.getElementById('searchInput').value       = '';
  document.getElementById('searchStatus').textContent= '';
  document.getElementById('main').classList.remove('visible');
  document.getElementById('recoSection').style.display   = 'none';
  document.getElementById('reviewSection').style.display = 'none';
  document.getElementById('twinsSection').style.display  = 'none';
  document.getElementById('loader').style.display = 'block';
  announce('Loading movie and generating content warnings, please wait.');
  const msgs = ['Fetching movie data...','Looking up the plot...','Asking Gemini...','Still working...'];
  let mi = 0;
  const msgTimer = setInterval(() => {
    mi = (mi + 1) % msgs.length;
    document.getElementById('loaderMsg').textContent = msgs[mi];
  }, 3000);
  try {
    const res  = await fetch('/api/load_movie', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({tmdb_id:id, spoiler_mode:spoilerMode})});
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    clearInterval(msgTimer);
    document.getElementById('loader').style.display = 'none';
    renderAll(data.movie, data.warnings, data.mpa_prediction || null);
    document.getElementById('main').scrollIntoView();
    checkWatchlistStatus(id);
    loadReviews(id);
    loadExternalReviews(id);
    loadContentTwins(id);
    document.getElementById('recoSection').style.display   = 'block';
    document.getElementById('reviewSection').style.display = 'block';
    document.getElementById('recoResults').innerHTML = '';
    document.getElementById('recoMsg').textContent   = '';
    document.getElementById('avoidSelect').value     = '';
    updateReviewForm();
    const gnEl = document.getElementById('genreNote');
    if (pendingGenreNote) {
      gnEl.textContent = pendingGenreNote;
      gnEl.style.display = 'block';
      pendingGenreNote = null;
    } else {
      gnEl.style.display = 'none';
    }
  } catch(e) {
    clearInterval(msgTimer);
    document.getElementById('loader').style.display = 'none';
    document.getElementById('searchStatus').textContent = e.message || 'Error loading movie. Please try again.';
  }
}

function renderAll(movie, wd, mpaPrediction) {
  currentMovie       = movie;
  currentWarningData = wd;
  currentPrediction  = mpaPrediction;
  const GUESS = {family: 'G or PG', teen: 'PG-13', adult: 'R or NC-17'};
  let mpaNote = '';
  if (mpaPrediction) {
    const guess = GUESS[mpaPrediction.label] || mpaPrediction.label;
    mpaNote = `<p class="mpa-note">${mpaPrediction.disagrees
      ? `Rated ${esc(movie.us_certification || '')}, but its warnings look more like a film rated ${esc(guess)}.`
      : `We couldn't find a rating. Its warnings look like a film rated ${esc(guess)}.`}</p>`;
  }

  // Older saved films may not have spoiler_full.
  const warnings = (spoilerMode && wd && wd.spoiler_full) || (wd && wd.spoiler_free) || {};
  const ORDER    = ['violence_gore','self_harm_suicide',
    'miscarriage_pregnancy_loss','animal_abuse','sexual_content_nudity','horror_intensity','substances','language'];
  const checked  = c => !!warnings[c] && SEV[warnings[c].severity] !== undefined;
  const rank     = c => checked(c) ? warnings[c].severity + (warnings[c].note_only ? 0.5 : 0) : 4;
  const sorted   = [...ORDER].sort((a, b) => rank(b) - rank(a));

  const failed = document.getElementById('checkFailed');
  failed.style.display = ORDER.every(checked) ? 'none' : 'block';

  // The band takes the color of the heaviest warning and sums up the rest.
  const at     = n => ORDER.filter(c => checked(c) && warnings[c].severity === n).map(c => IN_SENTENCE[c]);
  const levels = [3, 2, 1].filter(n => at(n).length);
  const missed = ORDER.filter(c => !checked(c));
  const noted  = ORDER.filter(c => checked(c) && warnings[c].note_only);
  const sum    = levels.map(n => `${SEV[n]} ${listOf(at(n).map(t => t === 'strong language' ? 'language' : t))}.`);
  if (noted.length)  sum.push(`See the note on ${listOf(noted.map(c => IN_SENTENCE[c]))}.`);
  if (missed.length === ORDER.length) sum.push("We couldn't check this film.");
  else if (missed.length) sum.push(`We couldn't check for ${listOf(missed.map(c => IN_SENTENCE[c]), 'or')}.`);
  if (!sum.length)   sum.push('The AI found nothing to warn about.');
  const color = ['', 'mild', 'moderate', 'severe'][levels[0] || 0] || (missed.length || noted.length ? 'unknown' : 'none');
  const meta  = document.getElementById('movieMeta');
  meta.style.setProperty('--band', `var(--${color})`);
  meta.style.setProperty('--on-band', `var(--on-${color})`);
  const image = movie.poster || (movie.poster_path && `https://image.tmdb.org/t/p/w342${movie.poster_path}`);
  meta.innerHTML = poster({poster: image && image.replace('/w200/', '/w342/')}) +
    `<div class="film-text"><h2 class="movie-title">${esc(movie.title)}</h2>` +
    `<p class="film-facts">${movie.us_certification ? `<span class="cert">${esc(movie.us_certification)}</span>` : ''}` +
    `<span>${esc([movie.year, movie.runtime_min && `${movie.runtime_min} minutes`, (movie.genres || []).join(', ')].filter(Boolean).join(', '))}</span></p>` +
    `<p class="film-sum">${esc(sum.join(' '))}</p></div>`;
  document.getElementById('movieAbout').innerHTML =
    (movie.overview ? `<p class="overview-blurb">${esc(movie.overview)}</p>` : '') + mpaNote;

  document.getElementById('wList').innerHTML = sorted.map(cat => {
    const d     = warnings[cat] || {};
    const label = esc(CATS[cat] || cat);
    if (!checked(cat)) {
      return `<div class="witem unknown" role="listitem"><span class="w-badge">Unknown</span><p class="w-lbl">${label}</p>` +
        `<p class="w-notes">We couldn't check this one.</p></div>`;
    }
    const sev  = d.severity;
    const sure = Math.round((d.confidence || 0) * 100);
    return `<div class="witem s${sev}" role="listitem">` +
      `<span class="w-badge">${d.note_only ? 'Note' : sev ? SEV[sev] : 'None found'}</span><p class="w-lbl">${label}</p>` +
      (d.notes ? `<p class="w-notes">${esc(d.notes)}</p>` : '') +
      (d.reviewed || sure >= 80 ? '' : `<p class="conf">The AI was only ${sure}% sure.</p>`) +
      `<div class="fb-row">` +
      `<button class="fb-btn" onclick="submitFeedback('warning','up','${cat}',null,this)" aria-label="${label}: this is right">This is right</button>` +
      `<button class="fb-btn" onclick="submitFeedback('warning','down','${cat}',null,this)" aria-label="${label}: this is wrong">This is wrong</button>` +
      `</div></div>`;
  }).join('');

  const source = document.getElementById('plotSource');
  const link   = wd && wd.plot_source;
  source.style.display = link ? 'block' : 'none';
  if (link) source.innerHTML = `Gemini also read the plot of <a href="${esc(link.url)}" target="_blank" rel="noopener">${esc(link.title)}</a> on Wikipedia (CC BY-SA 4.0). The link has spoilers.`;

  document.getElementById('main').classList.add('visible');
  document.body.classList.add('has-film');
  chatHistory = [];
  document.getElementById('chatBox').innerHTML = '<p class="fine">Ask anything about what happens in this film.</p>';
  if (window.showExampleChat) showExampleChat(currentTmdbId);
  announce(wd ? `Loaded ${movie.title}. Content warnings are displayed.`
              : `Loaded ${movie.title}, but its content warnings couldn't be checked.`);
}

// ── Recommendations ───────────────────────────────────────────
async function fetchRecommendations() {
  const avoid = document.getElementById('avoidSelect').value;
  const msg   = document.getElementById('recoMsg');
  const box   = document.getElementById('recoResults');
  if (!avoid)           { msg.textContent = 'Choose a warning first.'; return; }
  if (!currentTmdbId)   { msg.textContent = 'Load a movie first.'; return; }
  msg.textContent = 'Searching for similar movies...';
  box.innerHTML   = '';
  try {
    const res  = await fetch(`/api/recommendations/${currentTmdbId}`, {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({avoid_category: avoid})
    });
    const data = await res.json();
    if (!data.ok) { msg.textContent = data.error; return; }
    if (!data.recommendations.length) {
      msg.textContent = 'No similar movies passed this filter.';
      return;
    }
    const catLabel = document.getElementById('avoidSelect').options[document.getElementById('avoidSelect').selectedIndex].text;
    msg.textContent = `${count(data.recommendations.length, 'similar film')} where the AI found no ${catLabel.toLowerCase()}.`;
    box.innerHTML = data.recommendations.map(r => filmTile(r)).join('');
  } catch(e) {
    msg.textContent = 'Error fetching recommendations.';
  }
}

// ── External Reviews ──────────────────────────────────────────
// ── Content twins (K-Means cluster neighbors) ────────────────
async function loadContentTwins(tmdb_id) {
  const section = document.getElementById('twinsSection');
  try {
    const res  = await fetch(`/api/content_twins/${tmdb_id}`);
    const data = await res.json();
    if (!data.ok || !data.twins || !data.twins.length) {
      section.style.display = 'none';
      return;
    }
    document.getElementById('twinsHint').textContent =
      `These films got the closest set of warnings.${data.cluster_name ? ` As a group, they have ${data.cluster_name} than our other films.` : ''}`;
    document.getElementById('twinsGrid').innerHTML = filmList(data.twins);
    section.style.display = 'block';
  } catch (e) {
    section.style.display = 'none';
  }
}

async function loadExternalReviews(tmdb_id) {
  try {
    const res  = await fetch(`/api/external_reviews/${tmdb_id}`);
    const data = await res.json();

    // Ratings chips (IMDb, Rotten Tomatoes, Metacritic)
    const ratingsWrap = document.getElementById('extRatingsWrap');
    const ratingsBox  = document.getElementById('extRatings');
    if (data.ratings && data.ratings.length) {
      ratingsBox.innerHTML = data.ratings.map(r => `
        <div>
          <p class="rc-value">${esc(r.value)}</p>
          <p>${esc(r.source.replace('Internet Movie Database', 'IMDb'))}</p>
        </div>`).join('');
      ratingsWrap.style.display = 'block';
    } else {
      ratingsWrap.style.display = 'none';
    }

    // Written critic reviews from TMDB
    const extWrap = document.getElementById('extReviewsWrap');
    const extList = document.getElementById('extReviewsList');
    if (data.reviews && data.reviews.length) {
      extList.innerHTML = data.reviews.map(r => {
        const stars = r.rating ? `${r.rating}/10` : '';
        return `<div class="ext-review-card">
          <div class="er-head">
            <span class="er-author">${esc(r.author)}</span>
            <span class="er-source">${esc(r.source)}</span>
            ${stars ? `<span>${esc(stars)}</span>` : ''}
          </div>
          <p class="er-text">${esc(r.excerpt)}</p>
          ${r.url ? `<a class="er-link" href="${esc(r.url)}" target="_blank" rel="noopener">Read full review</a>` : ''}
        </div>`;
      }).join('');
      extWrap.style.display = 'block';
    } else {
      extWrap.style.display = 'none';
    }
  } catch(e) {
    console.error('External reviews error:', e);
  }
}

// ── Reviews ───────────────────────────────────────────────────
function setStar(v) {
  selectedStar = v;
  document.querySelectorAll('.star').forEach(s => {
    s.classList.toggle('active', parseInt(s.dataset.v) <= v);
  });
}

async function submitReview() {
  const msg  = document.getElementById('reviewMsg');
  const text = document.getElementById('reviewTA').value.trim();
  if (!text) { msg.className='err'; msg.textContent='Review cannot be empty.'; return; }
  if (!currentTmdbId) return;
  const res  = await fetch(`/api/reviews/${currentTmdbId}`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({review_text: text, rating: selectedStar})
  });
  const data = await res.json();
  if (data.ok) {
    msg.className = 'ok'; msg.textContent = 'Review posted!';
    document.getElementById('reviewTA').value = '';
    selectedStar = null;
    document.querySelectorAll('.star').forEach(s => s.classList.remove('active'));
    loadReviews(currentTmdbId);
  } else {
    msg.className = 'err'; msg.textContent = data.error;
  }
}

async function loadReviews(tmdb_id) {
  const res     = await fetch(`/api/reviews/${tmdb_id}`);
  const reviews = await res.json();
  const list    = document.getElementById('reviewList');
  if (!reviews.length) {
    list.innerHTML = '<p class="no-reviews">No reviews yet. Be the first!</p>';
    return;
  }
  list.innerHTML = reviews.map(r => {
    const stars = r.rating ? '&#9733;'.repeat(r.rating) + '&#9734;'.repeat(5 - r.rating) : '';
    const date  = r.created_at ? new Date(r.created_at).toLocaleDateString() : '';
    return `<div class="review-card">
      <div class="rv-head">
        <span class="rv-user">${esc(r.username)}</span>
        <span class="rv-stars">${stars}</span>
        <span class="rv-date">${date}</span>
      </div>
      <p class="rv-text">${esc(r.review_text)}</p>
    </div>`;
  }).join('');
}

// ── Spoiler toggle ────────────────────────────────────────────
function toggleSpoiler() {
  spoilerMode = !spoilerMode;
  document.getElementById('spBtn').setAttribute('aria-checked', String(spoilerMode));
  announce(spoilerMode ? 'Spoilers shown.' : 'Spoilers hidden.');
  // Re-render currently-loaded warnings so notes flip between blocks.
  // Chat replies pick up the new mode on the next message — they aren't re-fetched.
  if (currentMovie && currentWarningData) {
    renderAll(currentMovie, currentWarningData, currentPrediction);
  }
}

// ── Feedback ──────────────────────────────────────────────────
async function submitFeedback(type, rating, category, chatText, btn) {
  if (!currentTmdbId) return;
  const row = btn.closest('.fb-row');
  if (row) row.querySelectorAll('.fb-btn').forEach(b => b.disabled = true);
  try {
    await fetch('/api/feedback', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({movie_id: currentTmdbId, category, feedback_type: type, rating, chat_message_text: chatText})
    });
    btn.classList.add(rating === 'up' ? 'voted-up' : 'voted-down');
  } catch { if (row) row.querySelectorAll('.fb-btn').forEach(b => b.disabled = false); }
}

// ── Chat ──────────────────────────────────────────────────────
async function sendMsg() {
  const inp = document.getElementById('chatIn');
  const msg = inp.value.trim();
  if (!msg) return;
  const box = document.getElementById('chatBox');
  const btn = document.getElementById('sendBtn');
  const history = chatHistory;
  btn.disabled = true; inp.disabled = true;
  const u = document.createElement('div');
  u.className = 'msg u'; u.innerHTML = `<div class="msg-lbl">You</div>${esc(msg)}`;
  box.appendChild(u); inp.value = ''; box.scrollTop = 9999;
  try {
    const res  = await fetch('/api/chat', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({message:msg, spoiler_mode:spoilerMode, tmdb_id:currentTmdbId, history})});
    const data = await res.json();
    if (history !== chatHistory) return;  // another movie was loaded while waiting
    if (!res.ok) {
      box.insertAdjacentHTML('beforeend', `<div class="msg a">${esc(data.error || 'Error. Try again.')}</div>`);
      return;
    }
    const a = document.createElement('div');
    a.className = 'msg a';
    const responseText = data.response;
    history.push({role:'User', content:msg}, {role:'Assistant', content:responseText});
    a.innerHTML = `<div class="msg-lbl">AI</div>${esc(responseText)}`;
    const fbRow = document.createElement('div'); fbRow.className = 'fb-row';
    ['up','down'].forEach(r => {
      const b = document.createElement('button');
      b.className = 'fb-btn'; b.textContent = r==='up' ? 'This is right' : 'This is wrong';
      b.setAttribute('aria-label', r==='up'?'Rate response helpful':'Rate response not helpful');
      b.addEventListener('click', () => submitFeedback('chat', r, null, responseText, b));
      fbRow.appendChild(b);
    });
    a.appendChild(fbRow);
    box.appendChild(a); box.scrollTop = 9999;
    announce('AI response received.');
  } catch { box.insertAdjacentHTML('beforeend','<div class="msg a">Error. Try again.</div>'); }
  finally { btn.disabled = false; inp.disabled = false; inp.focus(); }
}
document.getElementById('chatIn').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); }
});

// ── Modal focus management ────────────────────────────────────
let _modalReturnFocus = null;
let _modalTrapHandler = null;

function _focusables(modal) {
  return modal.querySelectorAll(
    'button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
  );
}

function _openModal(modal, initialFocusEl) {
  _modalReturnFocus = document.activeElement;
  modal.classList.add('open');
  (initialFocusEl || _focusables(modal)[0] || modal).focus();
  _modalTrapHandler = e => {
    if (e.key !== 'Tab') return;
    const f = _focusables(modal);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  };
  modal.addEventListener('keydown', _modalTrapHandler);
}

function _closeModal(modal) {
  modal.classList.remove('open');
  if (_modalTrapHandler) { modal.removeEventListener('keydown', _modalTrapHandler); _modalTrapHandler = null; }
  if (_modalReturnFocus && typeof _modalReturnFocus.focus === 'function') _modalReturnFocus.focus();
  _modalReturnFocus = null;
}

// ── Prompt editor ─────────────────────────────────────────────
function _setPromptEditable(editable) {
  const show = (id, on) => { const el = document.getElementById(id); if (el) el.hidden = !on; };
  // Locked notice only when editing is disabled; editor controls only when enabled.
  show('promptLocked', !editable);
  show('promptHint', editable);
  show('promptTokenLabel', editable);
  show('promptToken', editable);
  show('promptSaveBtn', editable);
  show('promptResetBtn', editable);
  document.getElementById('promptTA').readOnly = !editable;
}
async function openPromptEditor() {
  const res  = await fetch('/api/prompt');
  const data = await res.json();
  document.getElementById('promptTA').value      = data.prompt;
  document.getElementById('promptMsg').textContent = '';
  _setPromptEditable(data.editable !== false);
  _openModal(document.getElementById('promptModal'), document.getElementById('promptTA'));
}
function closePromptEditor() { _closeModal(document.getElementById('promptModal')); }
async function savePrompt() {
  const prompt = document.getElementById('promptTA').value;
  const token  = document.getElementById('promptToken').value;
  const res    = await fetch('/api/prompt', {method:'POST', headers:{'Content-Type':'application/json', 'X-Admin-Token':token}, body:JSON.stringify({prompt})});
  const data   = await res.json();
  const msg    = document.getElementById('promptMsg');
  if (data.ok) { msg.className='modal-msg ok'; msg.textContent=data.message; setTimeout(closePromptEditor, 1500); }
  else          { msg.className='modal-msg err'; msg.textContent=data.error; }
}
async function resetPrompt() {
  const token = document.getElementById('promptToken').value;
  const res   = await fetch('/api/prompt/reset', {method:'POST', headers:{'X-Admin-Token':token}});
  const data  = await res.json();
  const msg   = document.getElementById('promptMsg');
  if (data.ok) { document.getElementById('promptTA').value = data.prompt; msg.className='modal-msg ok'; msg.textContent='Reset to default prompt.'; }
  else          { msg.className='modal-msg err'; msg.textContent=data.error; }
}
document.getElementById('promptModal').addEventListener('click', e => {
  if (e.target === document.getElementById('promptModal')) closePromptEditor();
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const pm = document.getElementById('promptModal');
  const sm = document.getElementById('sensitivityModal');
  if (pm.classList.contains('open')) closePromptEditor();
  else if (sm.classList.contains('open')) closeSensitivityEditor();
});

// ── Discover (merged mood + warning avoidance) ───────────────
let selectedMoodInput = null;

// Build avoid checkboxes
// Tracks avoid categories in the exact order the user checked them
let avoidSelectionOrder = [];

(function buildAvoidGrid() {
  const grid = document.getElementById('avoidGrid');
  grid.innerHTML = Object.entries(CATS).map(([k, v]) =>
    `<label>
      <input type="checkbox" class="avoid-chk" value="${k}" onchange="enforceAvoidLimit(this)">
      ${esc(v)}
    </label>`).join('');
})();

function enforceAvoidLimit(checkbox) {
  if (checkbox) {
    const val = checkbox.value;
    if (checkbox.checked) {
      if (!avoidSelectionOrder.includes(val)) avoidSelectionOrder.push(val);
    } else {
      avoidSelectionOrder = avoidSelectionOrder.filter(v => v !== val);
    }
  }
  const checked = document.querySelectorAll('.avoid-chk:checked');
  const msg     = document.getElementById('avoidLimitMsg');
  if (checked.length >= 3) {
    document.querySelectorAll('.avoid-chk:not(:checked)').forEach(c => c.disabled = true);
    msg.textContent = 'That\'s three. Untick one to swap it.';
  } else {
    document.querySelectorAll('.avoid-chk').forEach(c => c.disabled = false);
    msg.textContent = '';
  }
}

function selectMood(btn) {
  const wasSelected = btn.classList.contains('selected');
  document.querySelectorAll('.mood-option').forEach(b => {
    b.classList.remove('selected');
    b.setAttribute('aria-pressed', 'false');
  });
  // Picking a preset clears any custom text the user typed.
  const customInput = document.getElementById('moodCustom');
  if (customInput) customInput.value = '';
  if (wasSelected) {
    selectedMoodInput = null;
    return;
  }
  btn.classList.add('selected');
  btn.setAttribute('aria-pressed', 'true');
  selectedMoodInput = btn.dataset.mood;
}

function onMoodCustomInput() {
  // Typing a custom mood clears any selected preset chip.
  document.querySelectorAll('.mood-option').forEach(b => {
    b.classList.remove('selected');
    b.setAttribute('aria-pressed', 'false');
  });
  selectedMoodInput = null;
}

function renderMoodProfile(p) {
  const box = document.getElementById('moodProfileBox');
  const good = p && p.recommended_tones || [], bad = p && p.avoid_tones || [];
  box.style.display = good.length ? 'block' : 'none';
  box.textContent = `Looking for something ${listOf(good, 'or')}${bad.length ? `. Skipping anything ${listOf(bad, 'or')}` : ''}.`;
}

async function discoverMovies() {
  // avoidSelectionOrder preserves the exact order the user checked each box
  const avoid_categories = avoidSelectionOrder.filter(v =>
    document.querySelector(`.avoid-chk[value="${v}"]:checked`)
  );
  const msg  = document.getElementById('discoverMsg');
  const grid = document.getElementById('discoverGrid');
  const btn  = document.getElementById('discoverBtn');
  const customMood = (document.getElementById('moodCustom')?.value || '').trim();
  const moodToSend = customMood || selectedMoodInput || '';
  msg.textContent = 'Looking...';
  grid.innerHTML = '';
  btn.disabled   = true;
  document.getElementById('moodProfileBox').style.display = 'none';
  try {
    const res  = await fetch('/api/discover', {
      method: 'POST', headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        mood_input:               moodToSend,
        avoid_categories:         avoid_categories,
        avoid_categories_ordered: avoid_categories,   // selection-order array used by backend ranking
        sensitivities:            localSensitivities
      })
    });
    const data = await res.json();
    if (!data.ok) { msg.textContent = data.error; return; }
    if (data.mood_profile) renderMoodProfile(data.mood_profile);
    if (!data.recommendations.length) {
      msg.textContent = 'No films fit all of that. Try leaving out fewer things.';
      return;
    }
    msg.textContent = '';
    grid.innerHTML = filmList(data.recommendations);
  } catch(e) {
    msg.textContent = 'Error fetching recommendations.';
  } finally {
    btn.disabled = false;
  }
}

// ── Group Watch ───────────────────────────────────────────────
let groupMembers  = [];
let mergedProfile = null;

(function buildMemberSensGrid() {
  const grid = document.getElementById('memberSensGrid');
  grid.innerHTML = Object.entries(CATS).map(([k, v]) =>
    `<label>
      <input type="checkbox" class="msens" value="${k}">
      ${esc(v)}
    </label>`).join('');
})();

function addMember() {
  const name = document.getElementById('memberName').value.trim();
  const msg  = document.getElementById('addMemberMsg');
  msg.textContent = '';
  if (!name) { msg.textContent = 'Enter a name first.'; return; }
  const sens = [...document.querySelectorAll('.msens:checked')].map(i => i.value);
  groupMembers.push({name, sensitivities: sens});
  document.getElementById('memberName').value = '';
  document.querySelectorAll('.msens').forEach(i => i.checked = false);
  renderMemberList();
  document.getElementById('mergeBtn').disabled     = groupMembers.length < 1;
  document.getElementById('groupRecBtn').disabled  = true;
  document.getElementById('mergedProfile').style.display = 'none';
  mergedProfile = null;
}

function removeMember(idx) {
  groupMembers.splice(idx, 1);
  renderMemberList();
  document.getElementById('mergeBtn').disabled    = groupMembers.length < 1;
  document.getElementById('groupRecBtn').disabled = true;
  document.getElementById('mergedProfile').style.display = 'none';
  mergedProfile = null;
}

function renderMemberList() {
  const list = document.getElementById('memberList');
  list.innerHTML = groupMembers.map((m, i) => `
    <div class="member-card">
      <div>
        <p class="mc-name">${esc(m.name)}</p>
        <p class="mc-sens">${m.sensitivities.length ? `Avoids ${esc(listOf(m.sensitivities.map(c => IN_SENTENCE[c] || c)))}` : 'Fine with anything'}</p>
      </div>
      <button class="btn-link" onclick="removeMember(${i})" aria-label="Remove ${esc(m.name)}">Remove</button>
    </div>`).join('');
}

async function mergeGroupProfiles() {
  const btn = document.getElementById('mergeBtn');
  const msg = document.getElementById('mergeMsg');
  msg.textContent = '';
  btn.disabled = true; btn.textContent = 'Combining...';
  try {
    const res  = await fetch('/api/group/merge', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({members: groupMembers})
    });
    const data = await res.json();
    if (!data.ok) { msg.textContent = data.error || 'We couldn’t combine the lists. Try again.'; return; }
    mergedProfile = data.merged;
    renderMergedProfile(data.merged);
    document.getElementById('groupRecBtn').disabled = false;
  } catch(e) {
    msg.textContent = 'We couldn’t combine the lists. Try again.';
  } finally {
    btn.disabled = false; btn.textContent = 'Combine everyone’s lists';
  }
}

function renderMergedProfile(m) {
  document.getElementById('mpSummary').textContent = m.group_summary || '';
  const merged = m.merged_sensitivities || [];
  document.getElementById('mpTags').innerHTML = merged.map(s =>
    `<li>${esc(CATS[s] || s)}${(m.high_priority || []).includes(s) ? ' (more than one person)' : ''}</li>`).join('') +
    localSensitivities.filter(s => !merged.includes(s)).map(s => `<li>${esc(CATS[s])} (from My Filters)</li>`).join('');
  document.getElementById('mergedProfile').style.display = 'block';
}

async function findGroupMovies() {
  const msg  = document.getElementById('groupRecMsg');
  if (!mergedProfile) { msg.textContent = 'Combine everyone’s lists first.'; return; }
  const mood = document.getElementById('moodSelect').value;
  const grid     = document.getElementById('groupRecGrid');
  const btn      = document.getElementById('groupRecBtn');
  msg.textContent = 'Searching for movies...';
  grid.innerHTML  = '';
  btn.disabled    = true;
  try {
    const res  = await fetch('/api/group/recommend', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        merged_profile: mergedProfile,
        sensitivities: localSensitivities,
        mood,
        members: groupMembers   // ordered list used for group-priority weighting
      })
    });
    const data = await res.json();
    if (!data.ok) { msg.textContent = data.error; return; }
    if (!data.recommendations.length) { msg.textContent = 'No films work for everyone. Try another kind of film.'; return; }
    msg.textContent = `${count(data.recommendations.length, 'film')} with no warnings on your group’s list:`;
    grid.innerHTML = filmList(data.recommendations);
  } catch(e) {
    msg.textContent = 'Error fetching recommendations.';
  } finally {
    btn.disabled = false;
  }
}

// ── Sensitivity Profile ───────────────────────────────────────
const known = list => list.filter(c => c in CATS);  // drops categories we no longer have
let localSensitivities = known(JSON.parse(localStorage.getItem('sensitivities') || '[]'));

function showFilterCount() {
  const n = localSensitivities.length;
  document.getElementById('filtersBtn').textContent = n ? `My Filters (${n})` : 'My Filters';
}
showFilterCount();

function openSensitivityEditor() {
  const grid = document.getElementById('sensGrid');
  grid.innerHTML = Object.entries(CATS).map(([k, v]) => `
    <label>
      <input type="checkbox" value="${k}" ${localSensitivities.includes(k) ? 'checked' : ''}>
      ${esc(v)}
    </label>`).join('');
  document.getElementById('sensMsg').textContent = '';
  const modal = document.getElementById('sensitivityModal');
  _openModal(modal, grid.querySelector('input') || modal.querySelector('.btn'));
}

function closeSensitivityEditor() {
  _closeModal(document.getElementById('sensitivityModal'));
}

async function saveSensitivities() {
  const checked = [...document.querySelectorAll('#sensGrid input:checked')].map(i => i.value);
  localSensitivities = checked;
  localStorage.setItem('sensitivities', JSON.stringify(checked));
  showFilterCount();
  if (mergedProfile) renderMergedProfile(mergedProfile);
  const msg = document.getElementById('sensMsg');
  if (currentUser) {
    const res  = await fetch('/api/profile/sensitivities', {
      method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({sensitivities: checked})
    });
    const data = await res.json();
    if (data.ok) { msg.className='modal-msg ok'; msg.textContent='Saved.'; }
    else          { msg.className='modal-msg err'; msg.textContent=data.error; }
  } else {
    msg.className='modal-msg ok'; msg.textContent = window.REELSHIELD ? 'Saved in this browser.' : 'Saved in this browser. Log in to use it on other devices.';
  }
  setTimeout(closeSensitivityEditor, 1200);
}

document.getElementById('sensitivityModal').addEventListener('click', e => {
  if (e.target === document.getElementById('sensitivityModal')) closeSensitivityEditor();
});

// ── Watchlist ─────────────────────────────────────────────────
async function checkWatchlistStatus(tmdb_id) {
  if (!currentUser) { document.getElementById('wlBtn').style.display='none'; return; }
  const res  = await fetch(`/api/watchlist/check/${tmdb_id}`);
  const data = await res.json();
  setWatchlistButtonState(data.in_watchlist);
}

function setWatchlistButtonState(inList) {
  const btn = document.getElementById('wlBtn');
  btn.style.display       = 'block';
  btn.dataset.inList      = inList ? '1' : '0';
  btn.textContent         = inList ? 'Remove from watchlist' : 'Add to watchlist';
  btn.setAttribute('aria-label', inList ? 'Remove from watchlist' : 'Add to watchlist');
  btn.className           = 'btn btn-ghost';
}

async function toggleWatchlist() {
  if (!currentUser || !currentTmdbId) return;
  const btn    = document.getElementById('wlBtn');
  const inList = btn.dataset.inList === '1';
  const method = inList ? 'DELETE' : 'POST';
  await fetch(`/api/watchlist/${currentTmdbId}`, {method});
  checkWatchlistStatus(currentTmdbId);
  loadWatchlist();
}

async function loadWatchlist() {
  if (!currentUser) { document.getElementById('watchlistSection').style.display='none'; return; }
  const res  = await fetch('/api/watchlist');
  const data = await res.json();
  if (!data.ok || !data.watchlist.length) {
    document.getElementById('watchlistSection').style.display = data.ok ? 'none' : 'none';
    return;
  }
  document.getElementById('watchlistSection').style.display = 'block';
  renderWatchlistGrid(data.watchlist.map(m => ({...m, watchlist_badge:null, one_liner:null})));
}

function badgeClass(badge) {
  if (!badge) return '';
  if (badge.includes('Safe'))   return 'wl-badge-safe';
  if (badge.includes('Mild'))   return 'wl-badge-mild';
  return 'wl-badge-strong';
}

function renderWatchlistGrid(movies, ranked=false) {
  const grid = document.getElementById('wlGrid');
  grid.innerHTML = movies.map((m, i) => `
    <div class="wl-card" role="listitem">
      ${ranked ? `<span class="wc-rank">${m.rank || i+1}</span>` : ''}
      ${filmTile(m, `
        ${m.watchlist_badge ? `<span class="wc-badge ${badgeClass(m.watchlist_badge)}">${esc(m.watchlist_badge)}</span>` : ''}
        ${m.one_liner ? `<p class="wc-one-liner">${esc(m.one_liner)}</p>` : ''}
        ${m.match_reason ? `<p class="wc-one-liner">${esc(m.match_reason)}</p>` : ''}`)}
      <button class="btn-link" onclick="removeFromWatchlist(${m.tmdb_id})" aria-label="Remove ${esc(m.title||'')}">Remove</button>
    </div>`).join('');
}

async function removeFromWatchlist(tmdb_id) {
  await fetch(`/api/watchlist/${tmdb_id}`, {method:'DELETE'});
  if (currentTmdbId === tmdb_id) checkWatchlistStatus(tmdb_id);
  loadWatchlist();
}

async function rankWatchlist() {
  const msg = document.getElementById('wlRankMsg');
  msg.textContent = 'Asking Gemini to rank your watchlist...';
  document.getElementById('wlRankBtn').disabled = true;
  try {
    const res  = await fetch('/api/watchlist/rank', {method:'POST', headers:{'Content-Type':'application/json'}});
    const data = await res.json();
    if (!data.ok) { msg.textContent = data.error; return; }
    if (!data.ranked.length) { msg.textContent = 'Your watchlist is empty.'; return; }
    msg.textContent = `${count(data.ranked.length, 'film')}, starting with the best fit for your filters.`;
    renderWatchlistGrid(data.ranked, true);
  } catch(e) {
    msg.textContent = 'Error ranking watchlist.';
  } finally {
    document.getElementById('wlRankBtn').disabled = false;
  }
}

// ── Missing posters ──────────────────────────────────────────
// Image errors don't bubble, so listen on the way down.
document.addEventListener('error', e => {
  if (e.target.tagName !== 'IMG') return;
  const box = document.createElement('span');
  box.className   = 'no-poster';
  box.textContent = 'No poster';
  e.target.replaceWith(box);
}, true);

// ── Theme ─────────────────────────────────────────────────────
// Dark unless someone picks light.
const isLight = () => document.documentElement.style.colorScheme === 'light';
const showTheme = () => document.getElementById('themeBtn').setAttribute('aria-checked', !isLight());
function switchTheme() {
  const theme = isLight() ? 'dark' : 'light';
  document.documentElement.style.colorScheme = theme;
  try { localStorage.setItem('theme', theme); } catch {}
  showTheme();
}
showTheme();

// ── Init ──────────────────────────────────────────────────────
checkAuth();
