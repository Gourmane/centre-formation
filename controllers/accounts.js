import { User, Domain, Course, Session, Login } from '../models.js'
import { check, field, array, find, same, hash, verify, signIn } from '../middleware.js'

async function specialties(values) {
  const domains = await Domain.find()
  return array(values).map(({ domain, sub }) => {
    check(find(find(domains, domain)?.subs || [], sub), 'Spécialité inconnue.')
    return { domain, sub }
  })
}

export async function register(req, res) {
  const body = req.body
  const profile = {
    first: field(body.first), last: field(body.last),
    email: field(body.email).toLowerCase(), phone: field(body.phone),
    password: await hash(body.password), role: req.params.role
  }
  check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email), 'Adresse e-mail invalide.')
  check(/^\+?[\d .()-]+$/.test(profile.phone) && /^\d{7,15}$/.test(profile.phone.replace(/\D/g, '')), 'Téléphone invalide.')
  if (profile.role === 'trainer') {
    const photo = field(body.photo, 1400000)
    check(/^data:image\/(jpeg;base64,\/9j\/|png;base64,iVBORw0KGgo|webp;base64,UklGR)[A-Za-z0-9+/]+={0,2}$/.test(photo),
      'Photo JPEG, PNG ou WebP requise.')
    Object.assign(profile, {
      approved: false, photo, specialties: await specialties(body.specialties),
      qualifications: field(body.qualifications, 2000), experience: field(body.experience, 2000)
    })
  }
  const user = await User.create(profile)
  user.password = undefined
  user.photo = undefined
  res.status(201)
  await signIn(req, res, user)
}

export async function login(req, res) {
  const email = field(req.body.email).toLowerCase()
  const user = await User.findOne({ email }).select('+password')
  check(user && !user.disabled && await verify(req.body.password, user.password), 'Identifiants incorrects ou compte suspendu.', 401)
  user.password = undefined
  await signIn(req, res, user)
}

export async function updateSpecialties(req, res) {
  const selected = await specialties(req.body.specialties)
  const courses = await Course.find({ owner: req.user.id })
  check(courses.every(course => selected.some(item => same(item.sub, course.sub))),
    'Conservez les spécialités utilisées par vos modules.')
  req.user.specialties = selected
  await req.user.save()
  res.json(req.user)
}

export async function photo(req, res) {
  const user = await User.findById(req.params.id).select('+photo')
  check(user?.photo && (req.user?.role === 'admin' || same(user.id, req.user?.id) ||
    (user.approved && !user.disabled)), 'Photo indisponible.', 404)
  const [type, data] = user.photo.split(';base64,')
  res.type(type.slice(5)).send(Buffer.from(data, 'base64'))
}

export async function manageUser(req, res) {
  const user = await User.findById(req.params.id)
  check(user && user.role !== 'admin', 'Compte inaccessible.', 403)
  if (req.body.approve === true && user.role === 'trainer') {
    user.approved = true
  } else {
    check(typeof req.body.disabled === 'boolean')
    user.disabled = req.body.disabled
    if (user.disabled) await Login.deleteMany({ user: user.id })
  }
  await user.save()
  res.json(user)
}

export async function adminDashboard(req, res) {
  const [users, courses, sessions] = await Promise.all([
    User.find().select('+photo').lean(), Course.find(), Session.find().select('enrollments.user')
  ])
  const accounts = users.map(({ photo, ...profile }) => ({ ...profile, hasPhoto: !!photo }))
  res.json({ users: accounts, courses, sessions: sessions.length,
    enrollments: sessions.reduce((sum, s) => sum + s.enrollments.length, 0) })
}

export async function domainChange(req, res) {
  const { id, sub } = req.params
  const domain = id ? await Domain.findById(id) : new Domain()
  check(domain, 'Domaine introuvable.', 404)
  const item = sub ? domain.subs.id(sub) : domain
  check(item, 'Sous-domaine introuvable.', 404)
  if (req.method === 'DELETE') {
    const filter = sub ? { sub } : { domain: id }
    const used = await Course.exists(filter) || await User.exists({ specialties: { $elemMatch: filter } })
    check(!used, 'Ce domaine est utilisé par un formateur ou un module.', 409)
    if (!sub) {
      await domain.deleteOne()
      return res.json({})
    }
    item.deleteOne()
  } else {
    const name = field(req.body.name)
    if (sub || req.path.endsWith('/subs')) {
      check(!domain.subs.some(s => !same(s.id, sub) && s.name.toLowerCase() === name.toLowerCase()), 'Sous-domaine déjà créé.', 409)
      if (sub) item.name = name
      else domain.subs.push({ name })
    } else {
      domain.name = name
    }
  }
  await domain.save()
  res.status(req.method === 'POST' ? 201 : 200).json(domain)
}
