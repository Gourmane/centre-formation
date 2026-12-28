import mongoose from 'mongoose'

const { Schema, model } = mongoose
const required = { type: String, required: true, trim: true, maxlength: 180 }
const ref = { type: Schema.Types.ObjectId, required: true }
const positive = { type: Number, required: true, min: 1, validate: Number.isSafeInteger }
const list = type => ({ type: [type], validate: values => values.length > 0 })

export const Domain = model('Domain', new Schema({
  name: { ...required, unique: true },
  subs: [{ name: required }]
}, { optimisticConcurrency: true }))

export const User = model('User', new Schema({
  first: required, last: required, phone: required,
  email: { ...required, unique: true, lowercase: true },
  password: { ...required, select: false },
  role: { type: String, enum: ['admin', 'trainer', 'learner'], required: true },
  approved: Boolean, disabled: Boolean,
  photo: { type: String, select: false },
  qualifications: String, experience: String,
  specialties: [{ domain: ref, sub: ref }]
}))

export const Login = model('Login', new Schema({
  token: { ...required, unique: true },
  user: ref,
  expires: { type: Date, expires: 0 }
}))

const element = new Schema({ title: required, minutes: positive })
const chapter = new Schema({ title: required, elements: list(element), minutes: positive })
const course = new Schema({
  owner: ref, domain: ref, sub: ref, title: required,
  chapters: list(chapter), minutes: positive,
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  reason: String
}, { optimisticConcurrency: true })

course.pre('validate', function () {
  this.minutes = 0
  for (const chapter of this.chapters) {
    chapter.minutes = chapter.elements.reduce((sum, part) => sum + part.minutes, 0)
    this.minutes += chapter.minutes
  }
})
export const Course = model('Course', course)

const question = new Schema({
  text: required, options: list(required), correct: Number, points: positive
}, { _id: false })
const enrollment = new Schema({
  user: ref,
  mode: { type: String, enum: ['remote', 'onsite'], required: true },
  present: Boolean,
  result: { score: Number, total: Number, answers: { type: [Number], default: undefined } },
  review: { stars: { type: Number, min: 1, max: 5 }, comment: String }
}, { _id: false })

// A single atomic update reserves a place or records a learner's response.
export const Session = model('Session', new Schema({
  owner: ref, course: ref, parts: list(ref),
  start: { type: Date, required: true }, end: { type: Date, required: true },
  price: { type: Number, min: 0, required: true }, capacity: positive,
  mode: { type: String, enum: ['remote', 'onsite', 'both'], required: true },
  enrollments: [enrollment],
  quiz: [question],
  checks: [{
    time: Date, deadline: Date,
    responses: [{ user: ref, time: Date }]
  }]
}))
