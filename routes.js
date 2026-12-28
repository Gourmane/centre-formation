import { Router } from 'express'
import { Domain } from './models.js'
import { allow, logout } from './middleware.js'
import * as accounts from './controllers/accounts.js'
import * as courses from './controllers/courses.js'
import * as sessions from './controllers/sessions.js'

const api = Router()
const admin = allow('admin')
const trainer = allow('trainer')
const learner = allow('learner')

api.get('/me', async (req, res) => res.json({ user: req.user || null, domains: await Domain.find().sort('name') }))
api.get('/catalogue', sessions.catalogue)
api.get('/photo/:id', accounts.photo)
api.post('/login', accounts.login)
api.post('/logout', logout)
api.post('/register/:role', (req, res, next) => {
  if (!['trainer', 'learner'].includes(req.params.role)) return res.status(403).json({ error: 'Rôle interdit.' })
  next()
}, accounts.register)

api.get('/admin', admin, accounts.adminDashboard)
api.patch('/users/:id', admin, accounts.manageUser)
api.post(['/domains', '/domains/:id/subs'], admin, accounts.domainChange)
api.patch(['/domains/:id', '/domains/:id/subs/:sub'], admin, accounts.domainChange)
api.delete(['/domains/:id', '/domains/:id/subs/:sub'], admin, accounts.domainChange)
api.patch('/courses/:id/validation', admin, courses.validateCourse)

api.get('/trainer', trainer, sessions.trainerDashboard)
api.patch('/specialties', allow('trainer', false), accounts.updateSpecialties)
api.post('/courses', trainer, courses.saveCourse)
api.put('/courses/:id', trainer, courses.saveCourse)
api.delete('/courses/:id', trainer, courses.removeCourse)
api.post('/sessions', trainer, courses.schedule)
api.post('/sessions/:id/quiz', trainer, sessions.createQuiz)
api.post('/sessions/:id/checks', trainer, sessions.launch)
api.patch('/sessions/:id/presence/:user', trainer, sessions.markPresent)

api.get('/learner', learner, sessions.learnerDashboard)
api.post('/sessions/:id/enrollments', learner, sessions.enroll)
api.post('/sessions/:id/answers', learner, sessions.submitQuiz)
api.post('/sessions/:id/reviews', learner, sessions.review)
api.get('/notifications', learner, sessions.notifications)
api.post('/sessions/:id/checks/:check', learner, sessions.confirm)

export default api
