import { Course, Session, Domain } from '../models.js'
import { check, field, array, find, same, integer } from '../middleware.js'

export async function saveCourse(req, res) {
  const { title, chapters, domain, sub, version } = req.body
  const course = req.params.id ? await Course.findById(req.params.id) : new Course({ owner: req.user.id })
  check(course && same(course.owner, req.user.id), 'Module inaccessible.', 403)
  if (!course.isNew) check(course.__v === version, 'Actualisez le module.', 409)
  check(req.user.specialties.some(s => same(s.domain, domain) && same(s.sub, sub)) &&
    find((await Domain.findById(domain))?.subs || [], sub), 'Choisissez une de vos spécialités.')
  const ids = new Set()
  function keepId(items, id) {
    if (!id) return undefined
    check(find(items, id) && !ids.has(id), 'Identifiant de contenu invalide.')
    ids.add(id)
    return id
  }
  const content = array(chapters).map(chapter => {
    const old = find(course.chapters, chapter._id)
    return {
      _id: keepId(course.chapters, chapter._id), title: field(chapter.title),
      elements: array(chapter.elements).map(part => ({
        _id: keepId(old?.elements || [], part._id), title: field(part.title), minutes: integer(part.minutes)
      }))
    }
  })
  if (!course.isNew) {
    const scheduled = await Session.distinct('parts', { course: course.id })
    check(scheduled.every(id => ids.has(String(id))), 'Conservez les éléments des séances programmées.', 409)
  }
  course.set({ title: field(title), domain, sub, chapters: content, status: 'pending', reason: '' })
  await course.save()
  res.status(req.params.id ? 200 : 201).json(course)
}

export async function removeCourse(req, res) {
  const course = await Course.findOne({ _id: req.params.id, owner: req.user.id })
  check(course, 'Module inaccessible.', 403)
  check(!await Session.exists({ course: course.id }), 'Ce module est lié à une séance.', 409)
  await course.deleteOne()
  res.json({})
}

export async function validateCourse(req, res) {
  const course = await Course.findById(req.params.id)
  check(course && course.status === 'pending' && course.__v === req.body.version, 'Actualisez le module avant de valider.', 409)
  check(['approved', 'rejected'].includes(req.body.status))
  course.status = req.body.status
  course.reason = course.status === 'rejected' ? field(req.body.reason, 1000) : ''
  await course.save()
  res.json(course)
}

export function program(course, parts) {
  const chapters = []
  for (const chapter of course.chapters) {
    const elements = chapter.elements.filter(e => parts.some(id => same(id, e._id)))
    if (elements.length) chapters.push({
      title: chapter.title, elements, minutes: elements.reduce((sum, item) => sum + item.minutes, 0)
    })
  }
  return chapters
}

export async function schedule(req, res) {
  const { course, parts, start, end, price, mode, capacity } = req.body
  check(typeof course === 'string' && /^[0-9a-f]{24}$/.test(course), 'Module invalide.')
  const module = await Course.findOne({ _id: course, owner: req.user.id, status: 'approved' })
  check(module, 'Choisissez un module validé.', 403)
  check(array(parts).every(id => typeof id === 'string'), 'Sélection de contenu invalide.')
  const chapters = program(module, parts)
  check(chapters.flatMap(c => c.elements).length === parts.length, 'Sélection de contenu invalide.')
  const from = new Date(start)
  const to = new Date(end)
  const validTime = (text, date) => Number.isFinite(+date) &&
    (text === date.toISOString() || text === date.toISOString().replace('.000Z', 'Z'))
  check(validTime(start, from) && validTime(end, to) && from > new Date() && to > from &&
    start.slice(0, 10) === end.slice(0, 10),
    'Choisissez une date à venir et des horaires valides.')
  check(Number.isFinite(price) && price >= 0 && ['both', 'remote', 'onsite'].includes(mode))
  const session = await Session.create({
    owner: req.user.id, course, parts, start: from, end: to, price, mode, capacity: integer(capacity)
  })
  res.status(201).json(session)
}
