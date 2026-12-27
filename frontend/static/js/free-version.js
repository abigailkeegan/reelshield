// Runs ReelShield without a server. It answers the page's /api/ requests from
// data.js, which free-site/build.py makes from the saved films. The scoring
// matches backend/comfort_distance_recommender.py (see tests/test_free_site.py).
const FREE_CATS = [
  'violence_gore', 'self_harm_suicide', 'miscarriage_pregnancy_loss', 'sexual_content_nudity',
  'animal_abuse', 'substances', 'language', 'horror_intensity'
];
const GENRES = {
  28:'Action', 12:'Adventure', 16:'Animation', 35:'Comedy', 80:'Crime', 99:'Documentary', 18:'Drama',
  10751:'Family', 14:'Fantasy', 36:'History', 27:'Horror', 10402:'Music', 9648:'Mystery', 10749:'Romance',
  878:'Science Fiction', 53:'Thriller', 10752:'War', 37:'Western'
};
const GROUP_GENRES = {
  comedy:'Comedy', 'feel-good':'Comedy', adventure:'Adventure', family:'Family', drama:'Drama',
  animation:'Animation', 'sci-fi':'Science Fiction', romance:'Romance', documentary:'Documentary'
};
const MAX_SEVERITY = {exclude_all: 0, mild_ok: 1, moderate_ok: 2, all_ok: 3};
const MIN_CLEAR_CONFIDENCE = 0.4;

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
// Python rounds exact halves to the even digit, so this does too.
const round1 = x => {
  const t = x * 10, f = Math.floor(t);
  return (t - f === 0.5 ? (f % 2 ? f + 1 : f) : Math.round(t)) / 10;
};

function isClear(film, cat) {
  const w = film.warnings.spoiler_free[cat] || {};
  return !w.note_only && w.severity === 0 && (w.confidence || 0) >= MIN_CLEAR_CONFIDENCE;
}
function wellAssessed(film) {
  const c = FREE_CATS.map(k => film.warnings.spoiler_free[k] || {}).filter(w => w.severity != null);
  return c.length >= 5 && mean(c.map(w => w.confidence || 0)) >= MIN_CLEAR_CONFIDENCE;
}
const vector = film => FREE_CATS.map(k => {
  const w = film.warnings.spoiler_free[k] || {};
  return (w.severity || 0) / 3 * (w.confidence == null ? 1 : w.confidence);
});
const heaviest = film => Math.max(...FREE_CATS.map(k => (film.warnings.spoiler_free[k] || {}).severity || 0));

function comfortScore(vec, avoid, wProximity) {
  const open = vec.filter((_, i) => !avoid.includes(FREE_CATS[i]));
  if (!open.length) return 100;
  const proximity  = round1(mean(open) * 100);
  const engagement = round1(mean(open.map(s => s <= 0.6 ? s / 0.6 : 1 - (s - 0.6) ** 2 / 0.36)) * 100);
  return round1(proximity * wProximity + engagement * (1 - wProximity));
}

// Picks high scores while avoiding five films with the same warnings.
function pickVaried(films, topN = 5) {
  const unit = v => { const n = Math.hypot(...v); return n > 1e-9 ? v.map(x => x / n) : v.map(() => 0); };
  const pool = films.map(f => ({...f, unit: unit(f.vec)}));
  const picked = pool.splice(0, 1);
  while (picked.length < topN && pool.length) {
    let best = 0, bestValue = -Infinity;
    pool.forEach((f, i) => {
      const same  = Math.max(...picked.map(p => p.unit.reduce((s, x, j) => s + x * f.unit[j], 0)));
      const value = 0.7 * f.final_score / 100 - 0.3 * same;
      if (value > bestValue || (value === bestValue && f.tmdb_id < pool[best].tmdb_id)) { best = i; bestValue = value; }
    });
    picked.push(...pool.splice(best, 1));
  }
  return picked;
}

const card = f => ({tmdb_id: f.tmdb_id, title: f.title, year: f.year, poster: f.poster});
const byScore = (a, b) => b.final_score - a.final_score;

function discover(data, {mood_input, avoid_categories = [], sensitivities = []}) {
  const avoid = avoid_categories.slice(0, 3), mood = data.moods[mood_input];
  const all   = [...new Set([...sensitivities, ...avoid])];
  const limit = mood ? MAX_SEVERITY[mood.profile.warning_threshold] ?? 3 : 3;
  const pool  = data.films.filter(f => wellAssessed(f) && heaviest(f) <= limit && all.every(c => isClear(f, c)));
  if (!pool.length) return {ok: false, error: 'No saved films passed your filters. Try fewer warnings or another mood.'};
  let recs = pool.map(f => {
    const vec = vector(f);
    return {...card(f), vec, final_score: comfortScore(vec, all, 0.6)};
  }).sort(byScore);
  if (mood) {
    const raw = recs.map(r => mood.fit[r.tmdb_id]), lo = Math.min(...raw), span = Math.max(Math.max(...raw) - lo, 1e-6);
    recs.forEach((r, i) => {
      const score = (raw[i] - lo) / span * 100;
      r.mood_score  = Math.round(score);
      r.final_score = round1(0.5 * r.final_score + 0.5 * score);
    });
    recs = recs.sort(byScore).slice(0, 5);
  } else {
    recs = pickVaried(recs);
  }
  return {ok: true, mood_profile: mood ? mood.profile : null, recommendations: recs.map(({vec, unit, ...r}) => r)};
}

function groupMerge({members = []}) {
  const count = {};
  members.forEach(m => new Set(m.sensitivities).forEach(s => { count[s] = (count[s] || 0) + 1; }));
  const merged = FREE_CATS.filter(c => count[c]), shared = merged.filter(c => count[c] > 1);
  const people = `${members.length} ${members.length === 1 ? 'person' : 'people'}`;
  return {ok: true, merged: {
    merged_sensitivities: merged, high_priority: shared,
    group_summary: merged.length
      ? `We'll leave out films with any of these for ${people}.${shared.length ? ' ★ means more than one person picked it.' : ''}`
      : `Nobody in this group of ${people} picked anything to avoid.`
  }};
}

function groupRecommend(data, {members = [], mood = ''}, you = []) {
  const people = [you, ...members.map(m => m.sensitivities || [])];
  const all    = [...new Set(people.flat())], genre = GROUP_GENRES[mood];
  const recs = data.films
    .filter(f => wellAssessed(f) && all.every(c => isClear(f, c)) && (!genre || f.genres.includes(genre)))
    .map(f => {
      const vec = vector(f);
      return {...card(f), vec, final_score: round1(mean(people.map(p => comfortScore(vec, p, 0.65))))};
    }).sort(byScore);
  return {ok: true, recommendations: recs.length ? pickVaried(recs).map(r => ({...card(r), group_score: r.final_score})) : []};
}

const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function search(data, {query = '', genre_id}) {
  const q = plain(query), genre = GENRES[genre_id];
  const rank = f => { const t = plain(f.title); return t === q ? 0 : t.startsWith(q) ? 1 : 2; };
  const found = data.films
    .filter(f => (!genre || f.genres.includes(genre)) && q.split(' ').every(w => plain(f.title).includes(w)))
    .sort((a, b) => rank(a) - rank(b) || b.votes - a.votes);
  return {results: found.slice(0, 16).map(card), empty_note: 'This film isn’t saved in the free version. Try another title or pick a genre.'};
}

function answer(data, path, body, you) {
  const [, , route, id] = path.split('/');
  const film = data.byId[body.tmdb_id || id];
  switch (route) {
    case 'me':               return {logged_in: false};
    case 'reviews':          return [];
    case 'search':           return search(data, body);
    case 'load_movie':       return film ? {movie: film, warnings: film.warnings, mpa_prediction: film.mpa_prediction} : null;
    case 'content_twins':    return {ok: true, cluster_name: film.group, twins: film.twins.map(([t, distance]) => ({...card(data.byId[t]), distance}))};
    case 'external_reviews': return {ratings: film.ratings, reviews: []};
    case 'recommendations':  return {ok: true, recommendations: film.similar[body.avoid_category].map(t => card(data.byId[t]))};
    case 'discover':         return discover(data, body);
    case 'group':            return id === 'merge' ? groupMerge(body) : groupRecommend(data, body, you);
  }
  return null;
}

if (typeof module !== 'undefined') {
  module.exports = {answer};
} else {
  const data = window.REELSHIELD;
  data.byId = Object.fromEntries(data.films.map(f => [f.tmdb_id, f]));

  const liveFetch = window.fetch;
  window.fetch = async (url, options = {}) => {
    if (typeof url !== 'string' || !url.startsWith('/api/')) return liveFetch(url, options);
    const you    = JSON.parse(localStorage.getItem('sensitivities') || '[]').filter(c => FREE_CATS.includes(c));
    const result = answer(data, url, JSON.parse(options.body || '{}'), you);
    return new Response(JSON.stringify(result || {error: 'This isn’t in the free version.'}), {status: result ? 200 : 404});
  };

  const examples = Object.keys(data.chats).map(t =>
    `<button class="btn btn-sm btn-ghost" onclick="loadMovie(${t})">${data.byId[t].title}</button>`).join(' ');
  const note = document.getElementById('freeNote');
  note.innerHTML = `This free version has ${data.films.length} saved films and no live AI. ` +
    `<a href="https://github.com/abigailkeegan/reelshield">The full app’s code is on GitHub.</a><br>Try one: ${examples}`;
  note.hidden = false;
  document.getElementById('searchInput').placeholder = 'e.g. Toy Story, Jaws...';

  // Called by app.js after a film is shown.
  window.showExampleChat = id => {
    const chat = data.chats[id];
    const box  = document.getElementById('chatBox');
    box.innerHTML = chat
      ? '<p class="example-note">Example chat. These are real answers from the full app, saved in December 2026. AI answers can be wrong.</p>' +
        chat.map(m => `<div class="msg ${m.role === 'User' ? 'u' : 'a'}"><div class="msg-lbl">${m.role === 'User' ? 'You' : 'AI'}</div>` +
          `${esc(m.content).replace(/\*(.+?)\*/g, '<em>$1</em>')}</div>`).join('')
      : `<p class="example-note">Live chat runs only in the full app. See an example chat for:</p><p>${examples}</p>`;
  };
}
