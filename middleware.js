import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { User, Login } from './models.js'

export function check(condition, message = 'Données invalides.', status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}

export function field(value, max = 180) {
  check(typeof value === 'string' && value.trim() && value.trim().length <= max, 'Vérifiez les champs obligatoires.')
  return value.trim()
}

export function array(value) {
  check(Array.isArray(value) && value.length > 0, 'Sélectionnez au moins un élément.')
  return value
}

export function integer(value, min = 1) {
  check(Number.isSafeInteger(value) && value >= min)
  return value
}

export const same = (a, b) => String(a) === String(b)
export const find = (items, id) => items.find(item => same(item._id, id))

const derive = promisify(scrypt)
export async function hash(password, salt = randomBytes(16).toString('hex')) {
  check(typeof password === 'string' && password.length >= 8 && password.length <= 128,
    'Le mot de passe doit contenir entre 8 et 128 caractères.')
  const key = await derive(password, salt, 64)
  return salt + ':' + key.toString('hex')
}

export async function verify(password, saved) {
  const candidate = await hash(password, saved.split(':')[0])
  return timingSafeEqual(Buffer.from(candidate), Buffer.from(saved))
}

const digest = value => createHash('sha256').update(value).digest('hex')
const cookie = { httpOnly: true, sameSite: 'lax', path: '/' }
export async function authenticate(req, res, next) {
  const token = req.headers.cookie?.match(/(?:^|; *)centre=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (token) {
    req.login = await Login.findOne({ token: digest(token), expires: { $gt: new Date() } })
    if (req.login) req.user = await User.findOne({ _id: req.login.user, disabled: { $ne: true } })
  }
  res.set('Cache-Control', 'no-store')
  next()
}

export async function signIn(req, res, user) {
  if (req.login) await req.login.deleteOne()
  const token = randomBytes(32).toString('hex')
  const maxAge = 86400000
  await Login.create({ user: user.id, token: digest(token), expires: new Date(Date.now() + maxAge) })
  res.cookie('centre', token, { ...cookie, maxAge, secure: req.secure })
  res.json(user)
}

export async function logout(req, res) {
  if (req.login) await req.login.deleteOne()
  res.clearCookie('centre', cookie).json({})
}

export function allow(role, approved = true) {
  return (req, res, next) => {
    check(req.user, 'Connectez-vous pour continuer.', 401)
    check(req.user.role === role, 'Accès réservé.', 403)
    if (role === 'trainer' && approved) check(req.user.approved, 'Compte en attente de validation.', 403)
    next()
  }
}

export function errors(err, req, res, next) {
  if (err.code === 11000) return res.status(409).json({ error: 'Cette adresse ou ce domaine existe déjà.' })
  if (err.name === 'VersionError') return res.status(409).json({ error: 'Modification simultanée. Actualisez la page.' })
  if (['ValidationError', 'CastError', 'TypeError'].includes(err.name)) return res.status(400).json({ error: 'Données invalides.' })
  if (err.status === 413) return res.status(413).json({ error: 'Fichier trop volumineux.' })
  if (err instanceof SyntaxError) return res.status(400).json({ error: 'Requête invalide.' })
  if (err.status) return res.status(err.status).json({ error: err.message })
  console.error(err)
  res.status(500).json({ error: 'Erreur du serveur.' })
}
