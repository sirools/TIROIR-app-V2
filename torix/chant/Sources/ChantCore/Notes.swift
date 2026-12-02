// La mélodie : des notes (début, durée, hauteur MIDI), extraites de la voix
// de référence ou lues dans un MIDI, puis corrigeables à la main.
import Foundation

public struct Note: Codable, Equatable {
  /// Secondes depuis le début de la voix de référence.
  public var debut: Double
  public var duree: Double
  /// Hauteur MIDI (60 = do central, C4). Entière une fois arrondie.
  public var hauteur: Double
  public var fin: Double { debut + duree }
  public init(debut: Double, duree: Double, hauteur: Double) {
    self.debut = debut; self.duree = duree; self.hauteur = hauteur
  }
}

public struct Melodie: Codable, Equatable {
  public var notes: [Note]
  /// Durée totale de la référence, en secondes (l'export a exactement cette durée).
  public var duree: Double
  /// Nombre exact d'échantillons de la référence à 48 kHz (pour l'export).
  public var echantillons: Int
  public var tempo: Double
  public init(notes: [Note], duree: Double, echantillons: Int? = nil, tempo: Double = 90) {
    self.notes = notes; self.duree = duree; self.tempo = tempo
    self.echantillons = echantillons ?? Int((duree * frequenceRendu).rounded())
  }
}

public struct ReglagesNotes {
  /// Écart de hauteur (demi-tons) qui ouvre une nouvelle note.
  public var ecartHauteur: Double = 0.75
  /// Durée pendant laquelle le nouvel écart doit tenir.
  public var dureeChangement: Double = 0.04
  /// Note plus courte : fondue dans sa voisine, ou ignorée si isolée.
  public var dureeMin: Double = 0.07
  /// Creux d'énergie (dB) qui sépare deux syllabes sur la même hauteur.
  public var creux: Double = 5
  /// Trous sourds plus courts que ceci ne coupent pas la note.
  public var pontSourd: Double = 0.012
  /// Arrondir au demi-ton (sinon : hauteur chantée, au cent près).
  public var arrondir: Bool = true
  public init() {}
}

/// Découpe une courbe de hauteur en notes : une note par segment voisé,
/// recoupé aux changements de hauteur et aux creux d'énergie.
public func notesDepuisHauteur(_ trames: [TrameHauteur], reglages r: ReglagesNotes = ReglagesNotes()) -> [Note] {
  guard trames.count > 1 else { return [] }
  let pas = trames[1].temps - trames[0].temps
  var voise = trames.map { $0.f0 != nil }
  // Ponts sur les micro-trous sourds.
  let pont = Int((r.pontSourd / pas).rounded())
  var i = 0
  while i < voise.count {
    if !voise[i] {
      var j = i
      while j < voise.count, !voise[j] { j += 1 }
      if i > 0, j < voise.count, j - i <= pont { for k in i..<j { voise[k] = true } }
      i = j
    } else { i += 1 }
  }
  func hauteurTrame(_ k: Int) -> Double? {
    if let f = trames[k].f0 { return midi(f) }
    // Trame pontée : hauteur de la voisine voisée la plus proche.
    for e in 1...max(1, pont + 1) {
      if k - e >= 0, let f = trames[k - e].f0 { return midi(f) }
      if k + e < trames.count, let f = trames[k + e].f0 { return midi(f) }
    }
    return nil
  }
  var segments: [Range<Int>] = []
  i = 0
  let nChangement = max(2, Int((r.dureeChangement / pas).rounded()))
  while i < voise.count {
    guard voise[i] else { i += 1; continue }
    var j = i
    while j < voise.count, voise[j] { j += 1 }
    let h = (i..<j).map { hauteurTrame($0) ?? 0 }
    // Coupures : changement de hauteur durable…
    var coupures: Set<Int> = []
    var debutSeg = 0
    var k = 1
    while k < h.count {
      let ref = mediane(Array(h[debutSeg..<k])) ?? h[k]
      let fenetre = Array(h[k..<min(h.count, k + nChangement)])
      if fenetre.count == nChangement, let m = mediane(fenetre), abs(m - ref) > r.ecartHauteur,
         fenetre.allSatisfy({ abs($0 - m) < r.ecartHauteur }) {
        coupures.insert(k)
        debutSeg = k
        k += nChangement
      } else { k += 1 }
    }
    // …et creux d'énergie entre deux sommets (réarticulation sur la même note).
    let e = (i..<j).map { trames[$0].energie }
    let portee = max(2, Int((0.06 / pas).rounded()))
    if e.count > 2 * portee {
      for c in portee..<(e.count - portee) {
        let avant = e[(c - portee)..<c].max()!, apres = e[(c + 1)...(c + portee)].max()!
        let estMin = e[c] <= e[c - 1] && e[c] <= e[c + 1]
        if estMin, avant - e[c] >= r.creux, apres - e[c] >= r.creux,
           !coupures.contains(where: { abs($0 - c) < portee }) {
          coupures.insert(c)
        }
      }
    }
    var bornes = [0] + coupures.sorted() + [h.count]
    bornes = Array(Set(bornes)).sorted()
    for b in 0..<(bornes.count - 1) { segments.append((i + bornes[b])..<(i + bornes[b + 1])) }
    i = j
  }
  // Notes trop courtes : fondues dans la voisine collée, ou ignorées.
  let nMin = Int((r.dureeMin / pas).rounded())
  var fusion = segments
  var change = true
  while change {
    change = false
    for (n, s) in fusion.enumerated() where s.count < nMin {
      let colleAvant = n > 0 && fusion[n - 1].upperBound == s.lowerBound
      let colleApres = n + 1 < fusion.count && fusion[n + 1].lowerBound == s.upperBound
      if colleAvant && (!colleApres || fusion[n - 1].count >= fusion[n + 1].count) {
        fusion[n - 1] = fusion[n - 1].lowerBound..<s.upperBound
      } else if colleApres {
        fusion[n + 1] = s.lowerBound..<fusion[n + 1].upperBound
      }
      fusion.remove(at: n)
      change = true
      break
    }
  }
  return fusion.compactMap { s in
    // Hauteur : médiane du cœur de la note (60 % central).
    let marge = s.count / 5
    let coeur = (s.lowerBound + marge)..<max(s.lowerBound + marge + 1, s.upperBound - marge)
    guard let h = mediane(coeur.compactMap { hauteurTrame($0) }) else { return nil }
    let debut = max(0, trames[s.lowerBound].temps - pas / 2)
    let fin = trames[s.upperBound - 1].temps + pas / 2
    return Note(debut: debut, duree: fin - debut, hauteur: r.arrondir ? h.rounded() : (h * 100).rounded() / 100)
  }
}

/// Voix de référence → mélodie.
public func extraireMelodie(_ signal: [Float], frequence: Double, tempo: Double = 90,
                            hauteur: ReglagesHauteur = ReglagesHauteur(), notes: ReglagesNotes = ReglagesNotes()) -> Melodie {
  let trames = suivreHauteur(signal, frequence: frequence, reglages: hauteur)
  let duree = Double(signal.count) / frequence
  return Melodie(notes: notesDepuisHauteur(trames, reglages: notes), duree: duree,
                 echantillons: Int((duree * frequenceRendu).rounded()), tempo: tempo)
}

/// Recale légèrement les notes sur la grille du tempo.
/// - Parameters:
///   - division: subdivisions par temps (4 = doubles-croches).
///   - force: 0 = placement libre, 1 = collé à la grille.
public func quantifier(_ notes: [Note], tempo: Double, division: Int = 4, force: Double) -> [Note] {
  guard force > 0 else { return notes }
  let grille = 60 / tempo / Double(division)
  let f = min(1, force)
  var out = notes.map { n -> Note in
    let d = n.debut + f * ((n.debut / grille).rounded() * grille - n.debut)
    var e = n.fin + f * ((n.fin / grille).rounded() * grille - n.fin)
    if e - d < 0.03 { e = d + max(0.03, n.duree * (1 - f)) }
    return Note(debut: max(0, d), duree: e - max(0, d), hauteur: n.hauteur)
  }
  for k in 0..<max(0, out.count - 1) where out[k].fin > out[k + 1].debut {
    out[k].duree = max(0.02, out[k + 1].debut - out[k].debut)
  }
  return out
}

/// Groupes de notes séparés par un silence d'au moins `silence` secondes.
public func phrasesDeNotes(_ notes: [Note], silence: Double = 0.35) -> [[Int]] {
  var groupes: [[Int]] = []
  for (i, n) in notes.enumerated() {
    if i > 0, n.debut - notes[i - 1].fin < silence { groupes[groupes.count - 1].append(i) } else { groupes.append([i]) }
  }
  return groupes
}

/// Amène le nombre de phrases musicales à `nombre` (les lignes des paroles) :
/// on recolle les phrases séparées par les plus petits silences, ou on coupe
/// au plus grand silence intérieur.
public func ajusterPhrases(_ groupes: [[Int]], notes: [Note], nombre: Int) -> [[Int]] {
  var g = groupes
  guard nombre > 0 else { return g }
  while g.count > nombre {
    var meilleur = 0, plusPetit = Double.infinity
    for k in 0..<(g.count - 1) {
      let ecart = notes[g[k + 1].first!].debut - notes[g[k].last!].fin
      if ecart < plusPetit { plusPetit = ecart; meilleur = k }
    }
    g[meilleur] += g[meilleur + 1]
    g.remove(at: meilleur + 1)
  }
  while g.count < nombre {
    var cible: (groupe: Int, position: Int, ecart: Double)?
    for (k, grp) in g.enumerated() where grp.count > 1 {
      for p in 1..<grp.count {
        let ecart = notes[grp[p]].debut - notes[grp[p - 1]].fin
        if cible == nil || ecart > cible!.ecart { cible = (k, p, ecart) }
      }
    }
    guard let c = cible else { break }
    let grp = g[c.groupe]
    g[c.groupe] = Array(grp[..<c.position])
    g.insert(Array(grp[c.position...]), at: c.groupe + 1)
  }
  return g
}
