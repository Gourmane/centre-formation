import mongoose from 'mongoose'
import { connect } from './server.js'
import { Domain, User, Course, Session } from './models.js'
import { hash } from './middleware.js'

const password = 'Demo2027!'
const email = alias => alias + '@centre.test'
const quiz = [
  { text: 'Quelle méthode sélectionne un élément HTML par son identifiant ?', options: ['querySelectorAll', 'getElementById', 'createElement', 'appendChild'], correct: 1, points: 3 },
  { text: 'Quel événement correspond à un clic ?', options: ['click', 'load', 'scroll'], correct: 0, points: 2 }
]
const remote = user => ({ user: user.id, mode: 'remote' })

function session(module, start, end, price, mode, capacity, extra = {}) {
  return Session.create({
    owner: module.owner, course: module.id,
    parts: module.chapters.flatMap(chapter => chapter.elements.map(e => e.id)),
    start, end, price, mode, capacity, ...extra
  })
}

async function liveSession() {
  const [amine, aya, adam] = await Promise.all(['amine', 'aya', 'adam'].map(alias =>
    User.findOne({ email: email(alias), disabled: { $ne: true } })))
  const js = await Course.findOne({ owner: amine?.id, title: 'Initiation à JavaScript', status: 'approved' })
  if (!js || !aya || !adam) throw new Error('Comptes de démonstration ou module JavaScript indisponibles.')
  const now = Date.now()
  await session(js, new Date(now - 60000), new Date(now + 10800000), 250, 'remote', 12, {
    quiz, enrollments: [remote(aya), remote(adam)]
  })
  console.log('Séance à distance en cours pour les trois prochaines heures.')
}

async function seed() {
  await connect()
  if (await User.exists({ email: email('admin') })) {
    if (process.argv.includes('--presence')) return liveSession()
    console.log('Données de démonstration déjà présentes.')
    return
  }
  if (await User.exists({ email: /@centre\.test$/ })) {
    throw new Error('Adresses de démonstration déjà utilisées. Choisissez une nouvelle base dans MONGODB_URI.')
  }
  const specialties = {}
  for (const [name, names] of [
    ['Informatique', ['Développement web', 'Data Science', 'Cybersécurité', 'Intelligence artificielle']],
    ['Management', ['Marketing digital', 'Gestion de projets']]
  ]) {
    const domain = await Domain.findOne({ name }) || new Domain({ name })
    for (const label of names) {
      if (!domain.subs.some(s => s.name === label)) domain.subs.push({ name: label })
    }
    await domain.save()
    for (const sub of domain.subs) specialties[sub.name] = { domain: domain.id, sub: sub.id }
  }

  let number = 0
  async function account(alias, role, first, last, labels = [], approved = true) {
    const profile = {
      first, last, role, email: email(alias), password: await hash(password),
      phone: '060000000' + ++number
    }
    if (role === 'trainer') Object.assign(profile, {
      approved, specialties: labels.map(label => specialties[label]),
      qualifications: 'Master en ' + labels[0], experience: '5 ans de formation professionnelle.'
    })
    return User.create(profile)
  }

  const amine = await account('amine', 'trainer', 'Amine', 'Bennani', ['Développement web', 'Cybersécurité'])
  const sara = await account('sara', 'trainer', 'Sara', 'El Mansouri', ['Data Science', 'Intelligence artificielle'])
  const lina = await account('lina', 'trainer', 'Lina', 'Idrissi', ['Marketing digital', 'Gestion de projets'])
  await account('attente', 'trainer', 'Youssef', 'Alaoui', ['Développement web'], false)
  const aya = await account('aya', 'learner', 'Aya', 'Naciri')
  const adam = await account('adam', 'learner', 'Adam', 'Tazi')

  async function course(owner, label, title, content, status = 'approved') {
    const chapters = content.map(([title, ...parts]) => ({
      title, elements: parts.map(([title, minutes]) => ({ title, minutes }))
    }))
    return Course.create({ owner, title, chapters, ...specialties[label], status })
  }

  const js = await course(amine, 'Développement web', 'Initiation à JavaScript', [
    ['Introduction à JavaScript', ['Présentation de JavaScript', 20], ['Préparation de l’environnement', 30], ['Écriture d’un premier script', 40]],
    ['Manipulation du DOM', ['Sélection des éléments HTML', 30], ['Modification du contenu HTML', 40], ['Gestion des événements', 30]]
  ])
  const data = await course(sara, 'Data Science', 'Analyse de données avec Python', [
    ['Préparation des données', ['Importer un fichier CSV', 30], ['Nettoyer les données', 60]],
    ['Visualisation', ['Créer des graphiques', 90]]
  ])
  const security = await course(amine, 'Cybersécurité', 'Les bases de la cybersécurité', [
    ['Protéger ses comptes', ['Gestion des mots de passe', 45], ['Authentification à deux facteurs', 75]]
  ])
  const marketing = await course(lina, 'Marketing digital', 'Stratégie de marketing digital', [
    ['Campagnes numériques', ['Définir le public cible', 60], ['Mesurer les conversions', 90]]
  ])
  const project = await course(lina, 'Gestion de projets', 'Gestion de projet agile', [
    ['Organiser un sprint', ['Prioriser les tâches', 45], ['Préparer la revue', 45]]
  ])
  const ai = await course(sara, 'Intelligence artificielle', 'Découvrir l’intelligence artificielle', [
    ['Apprentissage automatique', ['Exemples de classification', 60], ['Évaluer un modèle', 60]]
  ])
  await course(amine, 'Développement web', 'Créer un site responsive', [
    ['Mise en page', ['Grilles CSS', 30], ['Requêtes média', 45]]
  ], 'pending')

  const today = new Date()
  function at(day, hour) {
    const date = new Date(today)
    date.setUTCHours(hour, 0, 0, 0)
    date.setUTCDate(date.getUTCDate() + day)
    return date
  }
  await session(js, at(2, 9), at(2, 12), 250, 'both', 20, { quiz, enrollments: [remote(adam)] })
  await session(data, at(3, 14), at(3, 17), 350, 'remote', 15, { enrollments: [remote(aya)] })
  await session(security, at(4, 10), at(4, 12), 180, 'onsite', 12)
  await session(marketing, at(5, 9), at(5, 12), 280, 'both', 18)
  await session(project, at(6, 14), at(6, 16), 200, 'onsite', 10)
  await session(ai, at(7, 10), at(7, 12), 300, 'remote', 25)
  await session(js, at(-2, 9), at(-2, 12), 250, 'onsite', 20, {
    quiz, enrollments: [
      { user: aya.id, mode: 'onsite', present: true },
      { user: adam.id, mode: 'onsite', present: true, result: { score: 5, total: 5, answers: [1, 0] }, review: { stars: 5, comment: 'Exercices très pratiques.' } }
    ]
  })
  await liveSession()
  await account('admin', 'admin', 'Nadia', 'Fassi')
  console.log('Données de démonstration créées.')
}

try {
  await seed()
} finally {
  await mongoose.disconnect()
}
