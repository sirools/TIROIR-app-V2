// Découpe une question en indices : mots, paires de mots et morceaux de mots.
// Les morceaux aident à reconnaître une faute de frappe ou une autre terminaison.
// Partagé par l'entraînement et par les réponses : les deux doivent découper pareil.
export function indices(question) {
  const words = question.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  const found = new Set()
  words.forEach((word, i) => {
    found.add(`m ${word}`)
    if (i) found.add(`p ${words[i - 1]} ${word}`)
    const padded = `<${word}>`
    for (let size = 3; size <= 5; size++) {
      for (let at = 0; at + size <= padded.length; at++) found.add(`c ${padded.slice(at, at + size)}`)
    }
  })
  return [...found]
}
