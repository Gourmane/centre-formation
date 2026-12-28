import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { app, connect } from '../server.js'
import { User, Session } from '../models.js'
import { hash } from '../middleware.js'

let server, base, domain, sub, course, session
const admin = {}, trainer = {}, other = {}, learner = {}, second = {}, third = {}
const password = 'Test2027!'
const profile = { first: 'Nora', last: 'Tazi', password, phone: '0600000000' }
const email = alias => alias + '@test.invalid'

async function request(client, path, body, expected = 200, method = body ? 'POST' : 'GET') {
  const response = await fetch(base + path, {
    method, headers: { cookie: client.cookie || '', 'content-type': 'application/json' },
    body: JSON.stringify(body)
  })
  const result = await response.json()
  assert.equal(response.status, expected, path + ' ' + JSON.stringify(result))
  if (response.headers.has('set-cookie')) client.cookie = response.headers.get('set-cookie').split(';')[0]
  return result
}

before(async () => {
  await connect('mongodb://127.0.0.1:27017/centre_test_' + new mongoose.Types.ObjectId())
  server = app.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  base = 'http://127.0.0.1:' + server.address().port + '/api'
  await User.create({ ...profile, email: email('admin'), password: await hash(password), role: 'admin' })
  await request(admin, '/login', { email: email('admin'), password })
})

after(async () => {
  server?.close()
  if (mongoose.connection.name?.startsWith('centre_test_')) await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})

test('Accès, domaines et sous-domaines', async () => {
  await request({}, '/admin', undefined, 401)
  await request({}, '/register/admin', profile, 403)
  domain = (await request(admin, '/domains', { name: 'Info' }, 201))._id
  const path = '/domains/' + domain
  await request(admin, path, { name: 'Informatique' }, 200, 'PATCH')
  const result = await request(admin, path + '/subs', { name: 'Web' }, 201)
  sub = result.subs[0]._id
  await request(admin, path + '/subs/' + sub, { name: 'Développement web' }, 200, 'PATCH')
  const extra = await request(admin, path + '/subs', { name: 'Autre' }, 201)
  await request(admin, path + '/subs/' + extra.subs[1]._id, {}, 200, 'DELETE')
  const temp = await request(admin, '/domains', { name: 'Temp' }, 201)
  await request(admin, '/domains/' + temp._id, {}, 200, 'DELETE')
})

test('Inscription et validation des formateurs', async () => {
  const data = { ...profile, specialties: [{ domain, sub }], qualifications: 'Master', experience: '5 ans',
    photo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=' }
  await request(trainer, '/register/trainer', { ...data, email: email('prof'), photo: '' }, 400)
  for (const [client, alias] of [[trainer, 'prof'], [other, 'autre']]) {
    const user = await request(client, '/register/trainer', { ...data, email: email(alias) }, 201)
    assert.equal(user.password, undefined)
    await request(client, '/courses', {}, 403)
    await request(client, '/admin', undefined, 403)
    await request(admin, '/users/' + user._id, { approve: true }, 200, 'PATCH')
  }
  await request(admin, '/domains/' + domain, {}, 409, 'DELETE')
})

test('Durées, refus, validation, modification et catalogue', async () => {
  const chapters = [{ title: 'DOM', elements: [{ title: 'Sélecteurs', minutes: 30 }, { title: 'Événements', minutes: 70 }] }]
  course = await request(trainer, '/courses', { title: 'JavaScript', domain, sub, chapters }, 201)
  assert.equal(course.minutes, 100)
  assert.equal(course.chapters[0].minutes, 100)
  const path = '/courses/' + course._id
  const validate = (status, reason, code = 200) => request(admin, path + '/validation', { status, reason, version: course.__v }, code, 'PATCH')
  await validate('rejected', '', 400)
  course = await validate('rejected', 'À compléter')
  const edit = () => request(trainer, path, { ...course, version: course.__v }, 200, 'PUT')
  course = await edit()
  course = await validate('approved')
  const start = new Date(Date.now() + 86400000)
  const data = { course: course._id, parts: [course.chapters[0].elements[0]._id], start,
    end: new Date(+start + 60000), price: 250, capacity: 2, mode: 'remote' }
  await request(other, '/sessions', data, 403)
  await request(trainer, '/sessions', { ...data, parts: [domain] }, 400)
  await request(trainer, '/sessions', { ...data, end: start }, 400)
  await request(trainer, '/sessions', { ...data, start: '2099-02-30T09:00:00Z', end: '2099-02-30T12:00:00Z' }, 400)
  session = await request(trainer, '/sessions', data, 201)
  const filters = '?q=selecteurs&domain=' + domain + '&sub=' + sub + '&mode=remote&min=200&max=250&date=' +
    start.toISOString().slice(0, 10) + '&trainer=' + course.owner
  const catalogue = async query => (await request({}, '/catalogue' + query)).sessions
  assert.equal((await catalogue(filters))[0].chapters[0].minutes, 30)
  assert.equal((await catalogue('?max=100')).length, 0)
  course = await edit()
  assert.equal((await catalogue('')).length, 0)
  course = await validate('approved')
  assert.equal((await catalogue('')).length, 1)
  await request(other, path, {}, 403, 'DELETE')
})

test('Places, concurrence, inscription et QCM', async () => {
  for (const [client, alias] of [[learner, 'a'], [second, 'b'], [third, 'c']]) {
    client.user = await request(client, '/register/learner', { ...profile, email: email(alias) }, 201)
  }
  const path = '/sessions/' + session._id
  const enroll = (client, code, mode = 'remote') => request(client, path + '/enrollments', { mode }, code)
  await enroll(learner, 400, 'onsite')
  await enroll(learner, 201)
  await enroll(learner, 409)
  const results = await Promise.all([second, third].map(client => fetch(base + path + '/enrollments', {
    method: 'POST', headers: { cookie: client.cookie, 'content-type': 'application/json' }, body: '{"mode":"remote"}'
  })))
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409])
  const quiz = { questions: [{ text: 'DOM ?', options: ['A', 'B'], points: 3, correct: 1 }] }
  await request(other, path + '/quiz', quiz, 403)
  await request(trainer, path + '/quiz', quiz, 201)
  const dashboard = await request(learner, '/learner')
  assert.equal(dashboard.sessions[0].quiz[0].correct, undefined)
  await request(learner, path + '/answers', { answers: [1] }, 403)
  await Session.updateOne({ _id: session._id }, { start: new Date(Date.now() - 60000) })
  await request(learner, path + '/answers', { answers: [3] }, 400)
  assert.deepEqual(await request(learner, path + '/answers', { answers: [1] }), { score: 3, total: 3 })
  await request(learner, path + '/answers', { answers: [0] }, 409)
  assert.equal((await request(trainer, '/trainer')).sessions[0].learners[0].result.score, 3)
  assert.equal((await request(admin, '/admin')).enrollments, 2)
})

test('Présence, échéance et avis', async () => {
  const path = '/sessions/' + session._id
  const checks = path + '/checks'
  const review = { stars: 5, comment: 'Très clair' }
  await request(learner, path + '/reviews', review, 403)
  await request(other, checks, {}, 403)
  await request(trainer, checks, {}, 201)
  const alert = (await request(learner, '/notifications')).alerts[0]
  const confirm = checks + '/' + alert.id
  const enrolledIds = (await request(trainer, '/trainer')).sessions[0].learners.map(e => e.user)
  const outsider = [second, third].find(c => !enrolledIds.includes(c.user._id))
  await request(outsider, confirm, {}, 409)
  await request(outsider, path + '/answers', { answers: [1] }, 403)
  await request(outsider, path + '/reviews', review, 403)
  await request(trainer, path + '/presence/' + learner.user._id, {}, 403, 'PATCH')
  await request(learner, confirm, {})
  await request(learner, confirm, {}, 409)
  assert.equal((await request(learner, '/notifications')).alerts.length, 0)
  await Session.updateOne({ _id: session._id }, { 'checks.0.deadline': new Date(0) })
  await request(trainer, checks, {}, 201)
  const next = (await request(learner, '/notifications')).alerts[0]
  await Session.updateOne({ _id: session._id }, { 'checks.1.deadline': new Date(0), end: new Date() })
  await request(learner, checks + '/' + next.id, {}, 409)
  await request(learner, path + '/reviews', { stars: 6 }, 400)
  await request(learner, path + '/reviews', review, 201)
  await request(learner, path + '/reviews', review, 409)
  const row = (await request(trainer, '/trainer')).sessions[0]
  assert.equal(row.average, 5)
  assert.deepEqual(row.checks.map(c => c.responses.length), [1, 0])
  const absent = [second, third].find(c => c.user._id === row.learners[1].user)
  await request(absent, path + '/reviews', review, 403)
  await request(trainer, checks, {}, 409)
  await request(admin, '/users/' + learner.user._id, { disabled: true }, 200, 'PATCH')
  await request(learner, '/learner', undefined, 401)
})

test('Présentiel, moyenne des avis et persistance après reconnexion', async () => {
  const users = [second, third]
  const onsite = await Session.create({
    course: course._id, owner: course.owner, parts: [course.chapters[0].elements[0]._id],
    capacity: 2, mode: 'onsite', price: 0, start: new Date(Date.now() - 120000), end: new Date(Date.now() - 60000),
    enrollments: users.map(client => ({ user: client.user._id, mode: 'onsite' }))
  })
  const path = '/sessions/' + onsite.id
  await request(trainer, path + '/checks', {}, 409)
  for (const [index, client] of users.entries()) {
    await request(client, path + '/reviews', { stars: 3 }, 403)
    await request(trainer, path + '/presence/' + client.user._id, {}, 200, 'PATCH')
    await request(client, path + '/reviews', { stars: 3 + index }, 201)
  }
  await request(second, '/logout', {})
  await request(second, '/learner', undefined, 401)
  await mongoose.disconnect()
  await connect('mongodb://127.0.0.1:27017/' + onsite.db.name)
  await request(second, '/login', { email: email('b'), password })
  const sessions = (await request(second, '/learner')).sessions
  const saved = sessions.find(row => row._id === onsite.id)
  assert.equal(saved.average, 3.5)
  assert.equal(saved.enrollment.review.stars, 3)
})
