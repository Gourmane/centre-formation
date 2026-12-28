import { Session, Course, User, Domain } from '../models.js'
import { field, array, integer, check, same, find } from '../middleware.js'
import { program } from './courses.js'

const person = user => ({ _id: user._id, first: user.first, last: user.last })
const name = user => user.first + ' ' + user.last

function summary(session, courses, trainers, domains) {
  const course = find(courses, session.course)
  const trainer = find(trainers, session.owner)
  const domain = find(domains, course?.domain)
  const reviews = session.enrollments.filter(e => e.review).map(e => e.review)
  const average = reviews.length ? reviews.reduce((sum, review) => sum + review.stars, 0) / reviews.length : null
  const { _id, start, end, price, capacity, mode } = session
  const data = {
    _id, start, end, price, capacity, mode, average,
    minutes: (end - start) / 60000, places: capacity - session.enrollments.length,
    trainer: person(trainer), title: 'Programme en validation'
  }
  if (course?.status === 'approved') {
    Object.assign(data, {
      title: course.title, domain: domain.name, sub: find(domain.subs, course.sub).name,
      domainId: course.domain, subId: course.sub, chapters: program(course, session.parts)
    })
  }
  return data
}

async function sessionData(filter) {
  const sessions = await Session.find(filter).sort('start').lean()
  const [courses, trainers, domains] = await Promise.all([
    Course.find({ _id: { $in: sessions.map(s => s.course) } }).lean(),
    User.find({ _id: { $in: sessions.map(s => s.owner) } }).lean(), Domain.find().lean()
  ])
  return sessions.map(session => ({
    session, data: summary(session, courses, trainers, domains),
    active: !find(trainers, session.owner).disabled
  }))
}

const normalize = text => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
export async function catalogue(req, res) {
  const results = await sessionData({ start: { $gt: new Date() } })
  const { domain, sub, mode, date, min, max, trainer, q } = req.query
  const sessions = results.filter(row => row.active && row.data.chapters).map(row => row.data)
  const trainers = [...new Map(sessions.map(s => [String(s.trainer._id), s.trainer])).values()]
  const filtered = sessions.filter(s => {
    const keywords = [s.title, s.domain, s.sub, name(s.trainer)]
    for (const chapter of s.chapters) keywords.push(chapter.title, ...chapter.elements.map(e => e.title))
    const text = normalize(keywords.join(' '))
    return (!domain || same(s.domainId, domain)) && (!sub || same(s.subId, sub)) &&
      (!mode || s.mode === 'both' || s.mode === mode) && (!trainer || same(s.trainer._id, trainer)) &&
      (!date || s.start.toISOString().startsWith(date)) && (!min || s.price >= Number(min)) &&
      (!max || s.price <= Number(max)) && normalize(String(q || '')).split(/\s+/).every(word => text.includes(word))
  })
  res.json({ sessions: filtered, trainers })
}

export async function trainerDashboard(req, res) {
  const courses = await Course.find({ owner: req.user.id })
  const rows = await sessionData({ owner: req.user.id })
  const users = await User.find({ _id: { $in: rows.flatMap(row => row.session.enrollments.map(e => e.user)) } })
    .select('first last email phone')
  const sessions = rows.map(({ session, data }) => ({
    ...data, quiz: session.quiz, checks: session.checks,
    learners: session.enrollments.map(e => ({ ...e, profile: find(users, e.user) }))
  }))
  res.json({ courses, sessions })
}

export async function learnerDashboard(req, res) {
  const rows = await sessionData({ 'enrollments.user': req.user.id })
  res.json({ sessions: rows.map(({ session, data }) => {
    const enrollment = session.enrollments.find(e => same(e.user, req.user.id))
    const quiz = session.quiz.map(({ text, options, points }) => ({ text, options, points }))
    return { ...data, enrollment, quiz }
  }) })
}

export async function enroll(req, res) {
  const { mode } = req.body
  check(['remote', 'onsite'].includes(mode))
  const session = await Session.findById(req.params.id)
  check(session && await Course.exists({ _id: session.course, status: 'approved' }) &&
    await User.exists({ _id: session.owner, disabled: { $ne: true } }), 'Séance indisponible.', 404)
  check(session.mode === 'both' || session.mode === mode, 'Mode indisponible.')
  const user = req.user.id
  const updated = await Session.updateOne({
    _id: session.id, start: { $gt: new Date() }, 'enrollments.user': { $ne: user },
    $expr: { $lt: [{ $size: '$enrollments' }, '$capacity'] }
  }, { $push: { enrollments: { user, mode } } })
  check(updated.modifiedCount, 'Séance complète, commencée ou inscription déjà enregistrée.', 409)
  res.status(201).json({ mode })
}

async function owned(req) {
  const session = await Session.findOne({ _id: req.params.id, owner: req.user.id })
  check(session, 'Séance inaccessible.', 403)
  return session
}

async function enrolled(req) {
  const session = await Session.findOne({ _id: req.params.id, 'enrollments.user': req.user.id })
  check(session, 'Inscription requise.', 403)
  return session
}

export async function createQuiz(req, res) {
  const session = await owned(req)
  const quiz = array(req.body.questions).map(q => {
    const options = array(q.options).map(option => field(option))
    const correct = integer(q.correct, 0)
    check(options.length >= 2 && new Set(options).size === options.length && correct < options.length,
      'Précisez au moins deux réponses distinctes et la bonne réponse.')
    return { text: field(q.text), options, correct, points: integer(q.points) }
  })
  const result = await Session.updateOne({ _id: session.id, 'quiz.0': { $exists: false } }, { $set: { quiz } })
  check(result.modifiedCount, 'QCM déjà créé.', 409)
  res.status(201).json({})
}

async function saveOnce(req, session, key, marker, value) {
  const result = await Session.updateOne({
    _id: session.id,
    enrollments: { $elemMatch: { user: req.user.id, [marker]: { $exists: false } } }
  }, { $set: { ['enrollments.$.' + key]: value } })
  check(result.modifiedCount, 'Réponse déjà enregistrée.', 409)
}

export async function submitQuiz(req, res) {
  const session = await enrolled(req)
  check(session.start <= new Date() && session.quiz.length, 'QCM indisponible.', 403)
  const answers = array(req.body.answers)
  check(answers.length === session.quiz.length)
  let score = 0
  let total = 0
  session.quiz.forEach((q, index) => {
    check(integer(answers[index], 0) < q.options.length)
    total += q.points
    if (answers[index] === q.correct) score += q.points
  })
  await saveOnce(req, session, 'result', 'result.score', { answers, score, total })
  res.json({ score, total })
}

export async function review(req, res) {
  const session = await enrolled(req)
  const enrollment = session.enrollments.find(e => same(e.user, req.user.id))
  check(session.end <= new Date() && enrollment.present, 'Séance terminée et présence confirmée requises.', 403)
  const stars = integer(req.body.stars)
  check(stars <= 5)
  const comment = req.body.comment ?? ''
  check(typeof comment === 'string' && comment.length <= 1000, 'Commentaire invalide.')
  await saveOnce(req, session, 'review', 'review.stars', { stars, comment: comment.trim() })
  res.status(201).json({})
}

export async function markPresent(req, res) {
  const session = await owned(req)
  check(session.start <= new Date(), 'Séance à venir.', 409)
  const result = await Session.updateOne({
    _id: session.id, enrollments: { $elemMatch: { user: req.params.user, mode: 'onsite' } }
  }, { $set: { 'enrollments.$.present': true } })
  check(result.matchedCount, 'Inscription en présentiel requise.', 403)
  res.json({})
}

export async function launch(req, res) {
  const session = await owned(req)
  const time = new Date()
  check(session.mode !== 'onsite' && session.start <= time && session.end > time, 'Séance à distance en cours requise.', 409)
  const deadline = new Date(Math.min(+session.end, +time + 30000))
  const result = await Session.updateOne({ _id: session.id, 'checks.deadline': { $not: { $gt: time } } },
    { $push: { checks: { time, deadline } } })
  check(result.modifiedCount, 'Vérification en cours.', 409)
  res.status(201).json({ deadline })
}

export async function notifications(req, res) {
  const now = new Date()
  const sessions = await Session.find({
    enrollments: { $elemMatch: { user: req.user.id, mode: 'remote' } }, 'checks.deadline': { $gt: now }
  }).select('checks course')
  const alerts = []
  for (const session of sessions) {
    const active = session.checks.find(c => c.deadline > now && !c.responses.some(r => same(r.user, req.user.id)))
    if (active) {
      const course = await Course.findOne({ _id: session.course, status: 'approved' }).select('title')
      alerts.push({ session: session.id, title: course?.title || 'Séance à distance', id: active.id, deadline: active.deadline })
    }
  }
  res.json({ now, alerts })
}

export async function confirm(req, res) {
  const user = req.user.id
  const time = new Date()
  const result = await Session.updateOne({
    _id: req.params.id,
    enrollments: { $elemMatch: { user, mode: 'remote' } },
    checks: { $elemMatch: { _id: req.params.check, deadline: { $gt: time }, 'responses.user': { $ne: user } } }
  }, {
    $push: { 'checks.$[check].responses': { user, time } },
    $set: { 'enrollments.$[learner].present': true }
  }, { arrayFilters: [{ 'check._id': req.params.check }, { 'learner.user': user }] })
  check(result.modifiedCount, 'Vérification expirée, déjà confirmée ou inaccessible.', 409)
  res.json({})
}
