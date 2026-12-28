const $ = selector => document.querySelector(selector)
const main = $('#main')
const dialog = $('dialog')
const state = { user: null, domains: [], sessions: [], courses: [], users: [] }
const roles = { admin: 'Administrateur', trainer: 'Formateur', learner: 'Apprenant' }
const modes = { remote: 'À distance', onsite: 'Présentiel', both: 'Hybride' }
const statuses = { approved: 'Validé', rejected: 'Refusé', pending: 'En attente' }
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;')
const name = user => esc(user.first + ' ' + user.last)
const find = (items, id) => items.find(item => item._id === id)
const date = value => new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
const time = value => new Date(value).toISOString().slice(11, 16)
const duration = minutes => [minutes >= 60 ? Math.floor(minutes / 60) + ' h' : '', minutes % 60 ? minutes % 60 + ' min' : ''].join(' ').trim()
const price = value => value.toLocaleString('fr-FR') + ' DH'
const option = (id, label, selected) => '<option value="' + esc(id) + '" ' + (id === selected ? 'selected' : '') + '>' + esc(label) + '</option>'
const button = (label, action, style = '') => '<button type="button" class="' + style + '" onclick="' + esc(action) + '">' + label + '</button>'
const empty = message => '<p class="empty">' + message + '</p>'
const input = (label, key, value = '', attributes = '') =>
  '<label>' + label + '<input name="' + key + '" value="' + esc(value) + '" required maxlength="180" ' + attributes + '></label>'
const select = (label, key, options) => '<label>' + label + '<select name="' + key + '" required>' + options + '</select></label>'
const submit = label => '<button type="submit">' + label + '</button>'
const fields = form => Object.fromEntries(new FormData(form))
const paths = {
  search: 'M20 20l-5-5 M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
  calendar: 'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16',
  time: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l3 2',
  user: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M4 21a8 7 0 0 1 16 0',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  filter: 'M3 7h4m4 0h10M3 17h10m4 0h4M11 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  screen: 'M3 4h18v13H3zM8 21h8m-4-4v4',
  building: 'M3 21h18M5 21V8l7-5 7 5v13M10 21v-6h4v6M9 10h.1M15 10h.1'
}
const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[key] + '"/></svg>'

async function api(path, body, method = body ? 'POST' : 'GET') {
  const response = await fetch('/api' + path, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Erreur de communication.')
  return data
}

let flashTimer
function flash(text, error = false) {
  const notice = $('#notice')
  notice.textContent = text
  notice.className = error ? 'failure' : ''
  clearTimeout(flashTimer)
  flashTimer = setTimeout(() => notice.textContent = '', 4500)
}

function failure(error) {
  if (dialog.open) $('#error').textContent = error.message
  else flash(error.message, true)
}

function modal(title, content, onSubmit) {
  $('#modal-title').textContent = title
  $('#body').innerHTML = content
  $('#error').textContent = ''
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  const form = dialog.querySelector('form')
  if (form && onSubmit) form.onsubmit = async event => {
    event.preventDefault()
    $('#error').textContent = ''
    const send = form.querySelector('[type=submit]')
    send.disabled = true
    try {
      await onSubmit(form)
    } catch (error) {
      failure(error)
    } finally {
      send.disabled = false
    }
  }
}

async function change(path, data, message, method = 'POST') {
  await api(path, data, method)
  dialog.close()
  flash(message)
  await refresh()
}

function navigation() {
  const user = state.user
  $('#links').innerHTML = '<a href="#catalogue">Catalogue</a>' + (user
    ? '<a href="#espace">Mon espace</a>'
    : button('Devenir formateur', "auth('trainer')", 'plain'))
  $('#account').innerHTML = user
    ? '<a href="#espace">' + name(user) + '</a>' + button('Déconnexion', 'logout()', 'outline')
    : button('Connexion', "auth('login')", 'plain') + button('Inscription', "auth('learner')")
  const catalogue = location.hash !== '#espace'
  $('#links a').classList.toggle('current', catalogue)
  $('#links a + a')?.classList.toggle('current', !catalogue)
}

async function refresh() {
  Object.assign(state, await api('/me'))
  navigation()
  if (location.hash === '#espace' && state.user) await dashboard()
  else await catalogue()
}

async function logout() {
  try {
    await api('/logout', {})
    state.user = null
    $('#alerts').replaceChildren()
    $('#alerts').dataset.ids = ''
    if (location.hash === '#catalogue') await refresh()
    else location.hash = '#catalogue'
  } catch (error) { failure(error) }
}

function specialties(items = []) {
  return '<fieldset><legend>Domaines et spécialités</legend>' + state.domains.map(domain =>
    '<strong>' + esc(domain.name) + '</strong>' + domain.subs.map(sub =>
      '<label class="choice"><input type="checkbox" name="specialty" value="' + domain._id + ':' + sub._id + '" ' +
      (items.some(item => item.sub === sub._id) ? 'checked' : '') + '>' + esc(sub.name) + '</label>').join('')
  ).join('') + '</fieldset>'
}

function selectedSpecialties(form) {
  return new FormData(form).getAll('specialty').map(value => {
    const [domain, sub] = value.split(':')
    return { domain, sub }
  })
}

function auth(role, sessionId) {
  const login = role === 'login'
  const trainer = role === 'trainer'
  const title = login ? 'Connexion' : trainer ? 'Devenir formateur' : 'Créer mon compte apprenant'
  const details = login ? '' : '<div class="pair">' + input('Prénom', 'first') + input('Nom', 'last') + '</div>' +
    input('Téléphone', 'phone', '', 'type="tel"')
  const trainerFields = trainer ? '<label>Photo de profil (1 Mo maximum)<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required></label>' +
    '<label>Qualifications<textarea name="qualifications" required maxlength="2000"></textarea></label>' +
    '<label>Expériences professionnelles<textarea name="experience" required maxlength="2000"></textarea></label>' + specialties() : ''
  const switchRole = login ? 'learner' : 'login'
  modal(title, '<form>' + details + input('Adresse e-mail', 'email', '', 'type="email" autocomplete="email"') +
    input('Mot de passe (8 caractères minimum)', 'password', '', 'type="password" minlength="8" maxlength="128"') +
    trainerFields + submit(login ? 'Se connecter' : 'Créer mon compte') + '</form>' +
    button(login ? 'Créer un compte apprenant' : 'J’ai déjà un compte', "auth('" + switchRole + "','" + (sessionId || '') + "')", 'plain'),
    async form => {
      const data = fields(form)
      if (trainer) {
        if (data.photo.size > 1048576) throw new Error('Choisissez une photo de 1 Mo maximum.')
        data.specialties = selectedSpecialties(form)
        data.photo = await new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result)
          reader.onerror = () => reject(new Error('Photo illisible.'))
          reader.readAsDataURL(data.photo)
        })
      }
      state.user = await api(login ? '/login' : '/register/' + role, data)
      dialog.close()
      navigation()
      if (sessionId && state.user.role === 'learner') enroll(sessionId)
      else if (location.hash === '#espace') await refresh()
      else location.hash = '#espace'
    })
}

window.addEventListener('hashchange', () => {
  dialog.close()
  window.scrollTo(0, 0)
  refresh().catch(failure)
})
window.addEventListener('DOMContentLoaded', () => {
  refresh().catch(failure)
  setInterval(poll, 2000)
})
