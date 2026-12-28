let tab = 0
let role
const tabs = {
  admin: ['Formateurs à valider', 'Contenus à valider', 'Domaines', 'Utilisateurs'],
  trainer: ['Mes modules', 'Mes séances', 'Inscrits', 'Résultats QCM', 'Présences'],
  learner: ['Mes inscriptions', 'Prochaines séances', 'Résultats QCM', 'Mes évaluations', 'Historique']
}

async function dashboard() {
  const user = state.user
  if (role !== user.role) tab = 0
  role = user.role
  const trainer = role === 'trainer'
  const pending = trainer && !user.approved
  if (!pending) Object.assign(state, await api('/' + role))
  main.innerHTML = '<div class="row heading"><div><small>ESPACE ' + roles[role].toUpperCase() +
    '</small><h1>' + name(user) + '</h1></div>' +
    (trainer ? button('Mes spécialités', 'editSpecialties()', 'outline') : '') + '</div>'
  if (pending) {
    main.innerHTML += empty('Votre inscription est en attente de validation par l’administrateur.')
    return
  }
  if (role === 'admin') {
    const stats = [state.users.length, state.courses.length, state.sessions, state.enrollments]
    main.innerHTML += '<div class="stats">' + ['Utilisateurs', 'Modules', 'Séances', 'Inscriptions'].map((label, index) =>
      '<article><b>' + stats[index] + '</b>' + label + '</article>').join('') + '</div>'
  }
  main.innerHTML += '<div class="tabs">' + tabs[role].map((label, index) =>
    button(label, 'showTab(' + index + ')', 'plain')).join('') + '</div><section id="panel"></section>'
  showTab(tab)
}

function showTab(index) {
  tab = index
  document.querySelectorAll('.tabs button').forEach((element, i) => element.setAttribute('aria-pressed', i === tab))
  const content = { admin: administration, trainer: teaching, learner: learning }
  $('#panel').innerHTML = content[role]() || empty('Aucun élément à afficher.')
}

function editSpecialties() {
  modal('Mes spécialités', '<form>' + specialties(state.user.specialties) + submit('Enregistrer') + '</form>',
    form => change('/specialties', { specialties: selectedSpecialties(form) }, 'Spécialités mises à jour.', 'PATCH'))
}

function subject(item) {
  const domain = find(state.domains, item.domain)
  return esc(domain.name + ' · ' + find(domain.subs, item.sub).name)
}

function userCard(user) {
  const id = user._id
  const trainer = user.role === 'trainer'
  const approval = trainer && !user.approved
    ? button('Valider le compte', "manage('" + id + "',{approve:true})") : ''
  const toggle = user.role !== 'admin' && tab === 3
    ? button(user.disabled ? 'Réactiver' : 'Suspendre', "manage('" + id + "',{disabled:" + !user.disabled + '})', 'outline') : ''
  return `<article><div class="row"><div class="row">
    ${user.hasPhoto ? '<img class="avatar" src="/api/photo/' + id + '" alt="">' : ''}
    <div><h3>${name(user)}</h3><p>${roles[user.role]} · ${user.disabled ? 'Suspendu' : approval ? 'En attente' : 'Actif'}</p></div>
    </div><div class="actions">${approval}${toggle}</div></div>
    <p>${esc(user.email)} · ${esc(user.phone)}</p>
    ${trainer ? '<p>' + user.specialties.map(subject).join(' / ') + '</p><p>' + esc(user.qualifications) + ' · ' + esc(user.experience) + '</p>' : ''}
  </article>`
}

function manage(id, data) {
  change('/users/' + id, data, 'Compte mis à jour.', 'PATCH').catch(failure)
}

function administration() {
  if (tab === 0) return state.users.filter(u => u.role === 'trainer' && !u.approved).map(userCard).join('')
  if (tab === 1) return state.courses.filter(c => c.status === 'pending').map(courseCard).join('')
  if (tab === 3) return state.users.map(userCard).join('')
  return button('Ajouter un domaine', "editDomain('/domains')") + state.domains.map(d => {
    const path = '/domains/' + d._id
    const controls = (url, item) => '<div class="actions">' +
      button('Modifier', "editDomain('" + url + "')", 'plain') +
      button('Supprimer', "remove('" + url + "')", 'danger') + '</div>'
    return '<article><div class="row"><h3>' + esc(d.name) + '</h3>' + controls(path, d) + '</div>' +
      d.subs.map(sub => '<div class="row line">' + esc(sub.name) + controls(path + '/subs/' + sub._id, sub) + '</div>').join('') +
      button('Ajouter un sous-domaine', "editDomain('" + path + "/subs')", 'outline') + '</article>'
  }).join('')
}

function editDomain(path) {
  const [, , id, , sub] = path.split('/')
  const domain = find(state.domains, id)
  const item = sub ? find(domain.subs, sub) : path.endsWith('/subs') ? null : domain
  const title = (item ? 'Modifier ' : 'Ajouter ') + (path.includes('/subs') ? 'un sous-domaine' : 'un domaine')
  modal(title, '<form>' + input('Nom', 'name', item?.name) + submit('Enregistrer') + '</form>',
    form => change(path, fields(form), 'Enregistré.', item ? 'PATCH' : 'POST'))
}

function remove(path) {
  modal('Confirmer la suppression', '<form>' + submit('Supprimer') + '</form>',
    () => change(path, {}, 'Suppression effectuée.', 'DELETE'))
}

function courseCard(c) {
  const id = c._id
  const admin = role === 'admin'
  const actions = admin
    ? button('Valider', "validate('" + id + "')") + button('Refuser', "rejectCourse('" + id + "')", 'outline')
    : button('Modifier', "editCourse('" + id + "')", 'outline') + button('Supprimer', "remove('/courses/" + id + "')", 'danger')
  const teacher = admin ? name(find(state.users, c.owner)) + ' · ' : ''
  return '<article><div class="row"><h3>' + esc(c.title) + '</h3><span class="badge ' + c.status + '">' + statuses[c.status] +
    '</span></div><p>' + teacher + subject(c) + ' · ' + duration(c.minutes) + '</p>' +
    (c.reason ? '<p class="danger">Motif du refus · ' + esc(c.reason) + '</p>' : '') +
    '<details ' + (admin ? 'open' : '') + '><summary>Programme</summary>' + program(c.chapters) + '</details>' +
    '<div class="actions">' + actions + '</div></article>'
}

function validate(id, reason) {
  const status = reason ? 'rejected' : 'approved'
  const data = { status, reason, version: find(state.courses, id).__v }
  return change('/courses/' + id + '/validation', data, 'Décision enregistrée.', 'PATCH').catch(failure)
}

function rejectCourse(id) {
  modal('Refuser le module', '<form><label>Motif du refus<textarea name="reason" required maxlength="1000"></textarea></label>' +
    submit('Confirmer le refus') + '</form>', form => validate(id, form.reason.value))
}

function sessionCard(s, content) {
  const rating = s.average ? ' · ★ ' + s.average.toFixed(1) + '/5' : ''
  return '<article><div class="row"><h3>' + esc(s.title) + '</h3><span class="badge">' + modes[s.mode] + '</span></div>' +
    info(s) + '<p>' + price(s.price) + ' · ' + s.places + ' place(s) libre(s)' + rating + '</p>' +
    (s.chapters ? '<details><summary>Programme</summary>' + program(s.chapters) + '</details>' : '') + content + '</article>'
}

function teaching() {
  if (tab === 0) return button('Créer un module', 'editCourse()') + state.courses.map(courseCard).join('')
  if (tab === 1) {
    return button('Planifier une séance', 'schedule()') + state.sessions.map(s => sessionCard(s,
      '<div class="actions">' + s.learners.length + ' / ' + s.capacity + ' inscrits · ' +
      (s.quiz.length ? s.quiz.length + ' question(s) au QCM' : button('Créer un QCM', "editQuiz('" + s._id + "')", 'outline')) +
      '</div>')).join('')
  }
  if (tab === 4) return state.sessions.map(s => sessionCard(s, attendance(s))).join('')
  return state.sessions.map(s => {
    const learners = s.learners.filter(e => tab === 2 || e.result?.score != null)
    if (!learners.length) return ''
    return sessionCard(s, learners.map(e => '<div class="line row">' + name(e.profile) + ' ' +
      (tab === 2 ? esc(e.profile.email) + ' · ' + esc(e.profile.phone) + ' · ' + modes[e.mode] :
        '<strong>' + e.result.score + ' / ' + e.result.total + '</strong>') + '</div>').join(''))
  }).join('')
}

function attendance(s) {
  const remote = s.learners.filter(e => e.mode === 'remote')
  const onsite = s.learners.filter(e => e.mode === 'onsite')
  const started = Date.now() >= Date.parse(s.start)
  const active = s.checks.some(c => Date.parse(c.deadline) > Date.now())
  const launch = s.mode !== 'onsite' && started && Date.now() < Date.parse(s.end) && !active
  const path = '/sessions/' + s._id
  let result = launch ? button('Lancer la vérification (30 s)', "sendPresence('" + path + "/checks')") : ''
  if (active) result += '<p>Vérification en cours…</p>'
  for (const learner of onsite) {
    result += '<div class="row line">' + name(learner.profile) + ' · Présentiel ' +
      (learner.present ? 'Présent' : started ? button('Marquer présent', "sendPresence('" + path + '/presence/' + learner.user + "',true)", 'outline') : 'À venir') + '</div>'
  }
  const responded = (c, e) => c.responses.some(r => r.user === e.user)
  for (const learner of remote) {
    const count = s.checks.filter(c => responded(c, learner)).length
    result += '<div class="row line">' + name(learner.profile) + ' · À distance <strong>' +
      (s.checks.length ? Math.round(100 * count / s.checks.length) + ' % (' + count + '/' + s.checks.length + ')' : 'Aucune vérification') + '</strong></div>'
  }
  for (const check of s.checks) {
    const names = present => remote.filter(e => responded(check, e) === present).map(e => name(e.profile)).join(', ') || '—'
    result += '<div class="chapter"><strong>Vérification à ' + new Date(check.time).toISOString().slice(11, 19) +
      '</strong><p>Présents (' + check.responses.length + ') · ' + names(true) + '</p><p>Sans réponse (' +
      (remote.length - check.responses.length) + ') · ' + names(false) + '</p></div>'
  }
  return result || '<p>Aucun inscrit.</p>'
}

function sendPresence(path, onsite) {
  change(path, {}, onsite ? 'Présence enregistrée.' : 'Vérification lancée.', onsite ? 'PATCH' : 'POST').catch(failure)
}

function learning() {
  return state.sessions.map(s => {
    const e = s.enrollment
    const ended = Date.now() >= Date.parse(s.end)
    const started = Date.now() >= Date.parse(s.start)
    if ((tab === 1 && started) || (tab === 2 && e.result?.score == null) ||
      (tab === 3 && !e.review) || (tab === 4 && !ended)) return ''
    let content = '<p>Participation · ' + modes[e.mode] + (e.present ? ' · Présence confirmée' : '') + '</p>'
    if (e.result?.score != null) content += '<p>QCM · ' + e.result.score + ' / ' + e.result.total + '</p>'
    else if (started && s.quiz.length) content += button('Répondre au QCM', "answer('" + s._id + "')")
    if (e.review) content += '<p>Mon évaluation · ' + '★'.repeat(e.review.stars) + ' ' + esc(e.review.comment) + '</p>'
    else if (ended && e.present) content += button('Évaluer la séance', "review('" + s._id + "')", 'outline')
    return sessionCard(s, content)
  }).join('')
}

let polling = false
async function poll() {
  if (polling || !state.user) return
  polling = true
  try {
    if (state.user.role === 'learner') {
      const { alerts, now } = await api('/notifications')
      const area = $('#alerts')
      if (area.dataset.ids !== alerts.map(a => a.id).join(',')) {
        area.dataset.ids = alerts.map(a => a.id).join(',')
        area.innerHTML = alerts.map(a => '<article><strong>Confirmez votre présence</strong><p>' + esc(a.title) +
          ' · <span id="time' + a.id + '"></span></p>' +
          button('Je suis présent', "confirmPresence('" + a.session + "','" + a.id + "')") + '</article>').join('')
      }
      for (const a of alerts) {
        $('#time' + a.id).textContent = Math.ceil((Date.parse(a.deadline) - Date.parse(now)) / 1000) + ' s'
      }
    } else if (role === 'trainer' && tab === 4 && $('#panel') && !dialog.open) {
      const results = await api('/trainer')
      if (tab === 4 && $('#panel')) {
        state.sessions = results.sessions
        const content = teaching()
        if ($('#panel').innerHTML !== content) $('#panel').innerHTML = content || empty('Aucune séance.')
      }
    }
  } catch (error) { failure(error) }
  finally { polling = false }
}

async function confirmPresence(session, id) {
  try {
    await api('/sessions/' + session + '/checks/' + id, {})
    flash('Présence confirmée.')
    await poll()
    if ($('#panel') && !dialog.open) await dashboard()
  } catch (error) { failure(error) }
}
