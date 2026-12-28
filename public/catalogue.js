let searchNumber = 0

async function catalogue() {
  const domains = state.domains.map(d => option(d._id, d.name)).join('')
  main.innerHTML = `
    <section class="hero">
      <div>
        <h1>Trouvez votre formation</h1>
        <p>En présentiel ou à distance, à votre rythme.</p>
        <label class="search">${icon('search')}<input type="search" name="q" placeholder="Rechercher une formation…" aria-label="Rechercher une formation" form="filters"></label>
      </div>
      <img src="classe.jpg" alt="Un formateur et ses apprenants en cours d’informatique">
    </section>
    <div class="catalogue">
      <form id="filters">
        <div class="row"><h2>${icon('filter')} Filtres</h2>${button('Réinitialiser', 'resetFilters()', 'plain')}</div>
        ${select('Domaine', 'domain', option('', 'Tous les domaines') + domains)}
        ${select('Sous-domaine', 'sub', '')}
        ${select('Formateur', 'trainer', '')}
        <label>Date<input name="date" type="date"></label>
        <fieldset><legend>Tarif (DH)</legend><div class="pair">
          <input type="number" name="min" min="0" placeholder="Min" aria-label="Prix minimum">
          <input type="number" name="max" min="0" placeholder="Max" aria-label="Prix maximum">
        </div></fieldset>
        <fieldset><legend>Mode de formation</legend>
          ${[['', 'Tous'], ...Object.entries(modes)].map(([key, label]) =>
            '<label class="choice"><input name="mode" type="radio" value="' + key + '" ' + (!key ? 'checked' : '') + '>' + label + '</label>').join('')}
        </fieldset>
      </form>
      <section>
        <div class="row heading"><h2>Formations disponibles <span id="count"></span></h2>
          <select id="sort" aria-label="Trier les formations">
            <option value="date">Date prochaine</option><option value="asc">Prix croissant</option><option value="desc">Prix décroissant</option>
          </select>
        </div>
        <div id="cards" aria-live="polite">Chargement…</div>
      </section>
    </div>`
  const form = $('#filters')
  form.onsubmit = event => event.preventDefault()
  form.oninput = event => {
    if (event.target.name === 'domain') updateSubs()
    search().catch(failure)
  }
  $('#sort').onchange = cards
  updateSubs()
  await search()
}

function resetFilters() {
  $('#filters').reset()
  updateSubs()
  search().catch(failure)
}

function updateSubs() {
  const domain = $('#filters').domain.value
  const subs = state.domains.filter(d => !domain || d._id === domain).flatMap(d => d.subs)
  $('#filters').sub.innerHTML = option('', 'Tous') + subs.map(s => option(s._id, s.name)).join('')
}

async function search() {
  const form = $('#filters')
  const number = ++searchNumber
  const result = await api('/catalogue?' + new URLSearchParams(new FormData(form)))
  if (number !== searchNumber || !$('#filters')) return
  form.trainer.innerHTML = option('', 'Tous les formateurs') +
    result.trainers.map(t => option(t._id, t.first + ' ' + t.last, form.trainer.value)).join('')
  state.sessions = result.sessions
  cards()
}

function info(s) {
  return '<p>' + icon('user') + name(s.trainer) + '</p><p>' + icon('calendar') + date(s.start) +
    '</p><p>' + icon('time') + time(s.start) + ' – ' + time(s.end) + ' UTC · ' + duration(s.minutes) + '</p>'
}

function cards() {
  const sessions = [...state.sessions]
  const order = $('#sort').value
  if (order !== 'date') sessions.sort((a, b) => (a.price - b.price) * (order === 'asc' ? 1 : -1))
  $('#count').textContent = sessions.length
  $('#cards').innerHTML = sessions.map(s => {
    const cover = { 'Data Science': 'data', 'Cybersécurité': 'security', 'Marketing digital': 'marketing', 'Gestion de projets': 'data' }[s.sub] || 'web'
    return `<article class="card">
      <div class="cover ${cover}"><span>${icon(s.mode === 'onsite' ? 'building' : 'screen')}${modes[s.mode]}</span></div>
      <div class="content">
        <small>${esc(s.sub)}</small>
        <h3>${esc(s.title)}</h3>
        ${info(s)}
        <div class="row bottom"><b>${price(s.price)}</b>${button('Voir la séance ' + icon('arrow'), "details('" + s._id + "')", 'plain')}</div>
      </div>
    </article>`
  }).join('') || empty('Aucune formation trouvée. Modifiez vos filtres.')
}

function program(chapters) {
  return chapters.map(c => '<section class="chapter"><div class="row"><strong>' + esc(c.title) + '</strong>' +
    duration(c.minutes) + '</div>' + c.elements.map(e => '<p class="row">' + esc(e.title) + '<span>' +
    duration(e.minutes) + '</span></p>').join('') + '</section>').join('')
}

function details(id) {
  const s = find(state.sessions, id)
  const canJoin = s.places && (!state.user || state.user.role === 'learner')
  modal(s.title, '<small>' + esc(s.domain) + ' · ' + esc(s.sub) + '</small>' + info(s) +
    '<p>' + (s.mode === 'both' ? 'Présentiel ou à distance' : modes[s.mode]) + ' · ' + price(s.price) +
    ' · ' + (s.places ? s.places + ' place(s) disponible(s)' : 'Complet') + '</p>' +
    '<h3>Programme pédagogique</h3>' + program(s.chapters) +
    (canJoin ? button('S’inscrire', "enroll('" + id + "')") : ''))
}

function enroll(id) {
  if (!state.user) return auth('learner', id)
  const session = find(state.sessions, id)
  const options = Object.entries(modes).filter(([key]) => key !== 'both' && (session.mode === key || session.mode === 'both'))
  modal('Inscription à la séance', '<form><h3>' + esc(session.title) + '</h3>' + info(session) +
    '<p>' + name(state.user) + ' · ' + esc(state.user.email) + ' · ' + esc(state.user.phone) + '</p>' +
    select('Mode de participation', 'mode', options.map(([key, label]) => option(key, label)).join('')) +
    submit('Confirmer · ' + price(session.price)) + '</form>', async form => {
      await api('/sessions/' + id + '/enrollments', fields(form))
      dialog.close()
      flash('Inscription confirmée.')
      if (location.hash === '#espace') await refresh()
      else location.hash = '#espace'
    })
}
