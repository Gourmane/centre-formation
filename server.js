import express from 'express'
import mongoose from 'mongoose'
import routes from './routes.js'
import { authenticate, check, errors } from './middleware.js'

export const app = express()
app.disable('x-powered-by')
app.use(express.static('public'))
app.use('/api', express.json({ limit: '2mb' }), (req, res, next) => {
  if (req.method !== 'GET') check(req.is('application/json'), 'JSON requis.', 415)
  next()
}, authenticate, routes)
app.use(errors)

export async function connect(uri = process.env.MONGODB_URI) {
  await mongoose.connect(uri || 'mongodb://127.0.0.1:27017/centre_formation', { serverSelectionTimeoutMS: 5000 })
  await Promise.all(Object.values(mongoose.models).map(model => model.init()))
}

if (process.argv[1] === import.meta.filename) {
  await connect()
  const port = Number(process.env.PORT || 3100)
  app.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port))
}
