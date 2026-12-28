function editCourse(id) {
  const course = find(state.courses, id)
  const options = state.user.specialties.map(item =>
    option(item.domain + ':' + item.sub, subject(item), course && course.domain + ':' + course.sub)).join('')
  modal(course ? 'Modifier le module' : 'Créer un module', '<form>' +
    input('Titre du module', 'title', course?.title) + select('Spécialité', 'subject', options) +
    '<div id="chapters"></div>' + button('Ajouter un chapitre', 'addChapter()', 'outline') +
    '<strong id="total"></strong>' + submit('Soumettre à validation') + '</form>', form => {
      const [domain, sub] = form.subject.value.split(':')
      const chapters = [...form.querySelectorAll('fieldset')].map(chapter => ({
        _id: chapter.dataset.id, title: chapter.querySelector('[name=chapter]').value,
        elements: [...chapter.querySelectorAll('.part')].map(part => ({
          _id: part.dataset.id, title: part.querySelector('[name=part]').value,
          minutes: Number(part.querySelector('[name=minutes]').value)
        }))
      }))
      const data = { title: form.title.value, domain, sub, chapters, version: course?.__v }
      return change('/courses' + (id ? '/' + id : ''), data, 'Module envoyé pour validation.', id ? 'PUT' : 'POST')
    })
  dialog.querySelector('form').oninput = updateDuration
  if (course) course.chapters.forEach(addChapter)
  else addChapter()
}

function addChapter(chapter = {}) {
  const container = $('#chapters')
  container.insertAdjacentHTML('beforeend', '<fieldset data-id="' + (chapter._id || '') + '">' +
    '<legend>Chapitre</legend>' + input('Titre du chapitre', 'chapter', chapter.title) +
    '<div class="parts"></div><div class="row">' + button('Ajouter un élément', 'addPart(this.closest("fieldset"))', 'plain') +
    button('Retirer le chapitre', 'removeField(this,"fieldset")', 'danger') + '</div><small></small></fieldset>')
  const el = container.lastElementChild
  if (chapter.elements) chapter.elements.forEach(part => addPart(el, part))
  else addPart(el)
}

function addPart(chapter, part = {}) {
  chapter.querySelector('.parts').insertAdjacentHTML('beforeend',
    '<div class="part">' + input('Élément', 'part', part.title) +
    input('Minutes', 'minutes', part.minutes, 'type="number" min="1"') +
    button('×', 'removeField(this,".part")', 'danger close') + '</div>')
  const row = chapter.querySelector('.parts').lastElementChild
  row.dataset.id = part._id || ''
  row.querySelector('button').setAttribute('aria-label', 'Retirer cet élément')
  updateDuration()
}

function removeField(control, selector) {
  const element = control.closest(selector)
  if (element.parentElement.children.length === 1) return failure(new Error('Conservez au moins un élément.'))
  element.remove()
  if ($('#total')) updateDuration()
}

function updateDuration() {
  let total = 0
  for (const chapter of $('#chapters').children) {
    const minutes = [...chapter.querySelectorAll('[name=minutes]')].reduce((sum, field) => sum + Number(field.value), 0)
    total += minutes
    chapter.querySelector('small').textContent = 'Chapitre · ' + (duration(minutes) || '0 min')
  }
  $('#total').textContent = 'Durée du module · ' + (duration(total) || '0 min')
}

function schedule() {
  const courses = state.courses.filter(c => c.status === 'approved')
  if (!courses.length) return flash('Un module validé est requis pour planifier une séance.', true)
  const options = courses.map(c => option(c._id, c.title)).join('')
  const modesList = Object.entries(modes).map(([key, label]) => option(key, label)).join('')
  modal('Planifier une séance', '<form>' + select('Module', 'course', options) +
    '<div id="selection"></div>' + input('Date', 'day', '', 'type="date" min="' + new Date().toISOString().slice(0, 10) + '"') +
    '<div class="pair">' + input('Début (UTC)', 'start', '', 'type="time"') + input('Fin (UTC)', 'end', '', 'type="time"') +
    '</div><strong id="elapsed"></strong>' + select('Mode de formation', 'mode', modesList) +
    '<div class="pair">' + input('Tarif (DH)', 'price', '', 'type="number" min="0" step="0.01"') +
    input('Places', 'capacity', '', 'type="number" min="1"') + '</div>' + submit('Publier la séance') + '</form>',
    form => {
      const data = fields(form)
      const at = time => data.day + 'T' + time + ':00Z'
      return change('/sessions', {
        course: data.course, parts: new FormData(form).getAll('part'), mode: data.mode,
        price: Number(data.price), capacity: Number(data.capacity), start: at(data.start), end: at(data.end)
      }, 'Séance publiée.')
    })
  const form = dialog.querySelector('form')
  function showParts() {
    const course = find(courses, form.course.value)
    $('#selection').innerHTML = course.chapters.map(c => '<fieldset><legend>' + esc(c.title) + '</legend>' +
      c.elements.map(e => '<label class="choice"><input type="checkbox" name="part" checked value="' +
        e._id + '">' + esc(e.title) + ' · ' + duration(e.minutes) + '</label>').join('') + '</fieldset>').join('')
  }
  form.course.onchange = showParts
  showParts()
  form.oninput = () => {
    const minutes = (form.end.valueAsNumber - form.start.valueAsNumber) / 60000
    $('#elapsed').textContent = minutes > 0 ? 'Durée de la séance · ' + duration(minutes) : ''
  }
}

function editQuiz(id) {
  modal('Créer un QCM', '<form><div id="questions"></div>' + button('Ajouter une question', 'addQuestion()', 'outline') +
    submit('Enregistrer le QCM') + '</form>', form => {
      const questions = [...form.querySelectorAll('fieldset')].map(q => ({
        text: q.querySelector('[name=text]').value, points: Number(q.querySelector('[name=points]').value),
        options: [...q.querySelectorAll('[name=option]')].map(o => o.value),
        correct: [...q.querySelectorAll('[type=radio]')].findIndex(r => r.checked)
      }))
      return change('/sessions/' + id + '/quiz', { questions }, 'QCM créé.')
    })
  addQuestion()
}

let questionNumber = 0
function addQuestion() {
  const container = $('#questions')
  container.insertAdjacentHTML('beforeend', '<fieldset data-group="q' + (++questionNumber) + '">' +
    '<legend>Question</legend>' + input('Énoncé', 'text') + input('Points', 'points', 1, 'type="number" min="1"') +
    '<p>Cochez la bonne réponse.</p><div class="options"></div>' +
    '<div class="row">' + button('Ajouter une réponse', 'addOption(this.closest("fieldset"))', 'plain') +
    button('Retirer la question', 'removeField(this,"fieldset")', 'danger') + '</div></fieldset>')
  addOption(container.lastElementChild)
  addOption(container.lastElementChild)
}

function addOption(question) {
  question.querySelector('.options').insertAdjacentHTML('beforeend',
    '<div class="choice"><input type="radio" required aria-label="Bonne réponse" name="' + question.dataset.group +
    '"><input name="option" aria-label="Proposition" placeholder="Proposition" required maxlength="180">' +
    button('×', 'removeField(this,".choice")', 'close danger') + '</div>')
}

function answer(id) {
  const quiz = find(state.sessions, id).quiz
  modal('Répondre au QCM', '<form>' + quiz.map((q, index) => '<fieldset><legend>' + esc(q.text) + ' · ' + q.points +
    ' pt</legend>' + q.options.map((o, i) => '<label class="choice"><input required type="radio" name="q' + index +
      '" value="' + i + '">' + esc(o) + '</label>').join('') + '</fieldset>').join('') + submit('Valider mes réponses') +
    '</form>', async form => {
      const answers = quiz.map((_, i) => Number(fields(form)['q' + i]))
      const result = await api('/sessions/' + id + '/answers', { answers })
      dialog.close()
      flash('Votre score · ' + result.score + ' / ' + result.total)
      await dashboard()
    })
}

function review(id) {
  modal('Évaluer la séance', '<form><fieldset><legend>Votre note</legend><div class="stars">' +
    [5, 4, 3, 2, 1].map(i => '<input required type="radio" name="stars" value="' + i + '" id="star' + i +
      '"><label for="star' + i + '" aria-label="' + i + ' étoiles">★</label>').join('') +
    '</div></fieldset><label>Commentaire (facultatif)<textarea maxlength="1000" name="comment"></textarea></label>' +
    submit('Envoyer mon évaluation') + '</form>', form => {
      const data = fields(form)
      return change('/sessions/' + id + '/reviews', { ...data, stars: Number(data.stars) }, 'Évaluation enregistrée.')
    })
}
