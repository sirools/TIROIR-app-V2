// Le chant : chaque syllabe, dite par la voix de synthèse, est posée sur ses
// notes. La consonne d'attaque passe juste avant la note (comme un chanteur),
// la voyelle est étirée sur toute la note et calée sur sa hauteur, la
// consonne finale ferme la note. Les silences de la référence restent des
// silences ; une respiration discrète précède chaque phrase après un vrai
// silence. Aucun effet, aucune réverbération, aucune normalisation : on ne
// baisse le volume que si ça écrêterait.
import Foundation

public struct ReglagesChant: Codable, Equatable {
  /// Durée du glissement d'une note à l'autre (s).
  public var transition: Double = 0.05
  /// Vibrato : amplitude crête en cents (0 = aucun), fréquence, notes concernées.
  public var vibratoCents: Double = 15
  public var vibratoFrequence: Double = 5.5
  public var vibratoDureeMin: Double = 0.4
  public var vibratoDelai: Double = 0.2
  public var respirations: Bool = true
  /// Décalage de toute la mélodie, en demi-tons (pour la tessiture de la voix).
  public var transposition: Double = 0
  public init() {}
}

public struct SyllabeAnalysee {
  public var audio: [Float]
  /// Voyelle (noyau voisé le plus fort), en échantillons.
  public var voyelle: Range<Int>
  public var marques: [Marque]
}

/// Repère la voyelle d'une syllabe dite et ses marques de période.
public func analyserSyllabe(_ audio: [Float], frequence: Double = frequenceRendu) -> SyllabeAnalysee {
  let trames = suivreHauteur(audio, frequence: frequence)
  let marques = marquesDePeriode(audio, trames: trames, frequence: frequence)
  let n = audio.count
  let voisees = trames.indices.filter { trames[$0].f0 != nil }
  guard let fort = voisees.max(by: { trames[$0].energie < trames[$1].energie }) else {
    return SyllabeAnalysee(audio: audio, voyelle: (n / 4)..<max(n / 4 + 1, 3 * n / 4), marques: marques)
  }
  let seuil = trames[fort].energie - 10
  var a = fort, b = fort
  while a > 0, trames[a - 1].f0 != nil, trames[a - 1].energie >= seuil { a -= 1 }
  while b + 1 < trames.count, trames[b + 1].f0 != nil, trames[b + 1].energie >= seuil { b += 1 }
  let pas = trames.count > 1 ? trames[1].temps - trames[0].temps : 0.005
  let debut = max(0, Int(((trames[a].temps - pas / 2) * frequence).rounded()))
  let fin = min(n, Int(((trames[b].temps + pas / 2) * frequence).rounded()))
  return SyllabeAnalysee(audio: audio, voyelle: debut..<max(debut + 1, fin), marques: marques)
}

public struct RenduChant {
  /// Toute la chanson, exactement aussi longue que la référence.
  public var complet: [Float]
  /// Une piste par phrase, de même longueur, silence ailleurs.
  public var phrases: [[Float]]
  /// Où la voyelle de chaque syllabe tient, en secondes (pour la mesure).
  public var voyelles: [ClosedRange<Double>]
  public var placements: [Placement]
  /// Gain appliqué pour ne pas écrêter (1 = rien).
  public var gain: Float
}

/// Courbe de hauteur (MIDI) d'une syllabe, sans transposition.
func courbe(_ p: Placement, precedente: Double?, _ r: ReglagesChant) -> (Double) -> Double {
  let notes = p.notes
  let tr = max(0.001, r.transition)
  return { t in
    var h = notes[0].hauteur
    if let prec = precedente, t < notes[0].debut + tr / 2 {
      h = prec + (notes[0].hauteur - prec) * douceur((t - (notes[0].debut - tr / 2)) / tr)
    }
    for j in 0..<max(0, notes.count - 1) {
      let c = (notes[j].fin + notes[j + 1].debut) / 2
      if t >= c - tr / 2 { h = notes[j].hauteur + (notes[j + 1].hauteur - notes[j].hauteur) * douceur((t - (c - tr / 2)) / tr) }
    }
    if r.vibratoCents > 0, let n = notes.first(where: { t >= $0.debut && t < $0.fin }), n.duree >= r.vibratoDureeMin {
      let d = t - (n.debut + r.vibratoDelai)
      if d > 0 { h += r.vibratoCents / 100 * sin(2 * .pi * r.vibratoFrequence * d) * douceur(d / 0.15) }
    }
    return h
  }
}

/// - Parameters:
///   - audios: une syllabe dite par placement, à 48 kHz, silences rognés.
///   - echantillons: longueur exacte de la référence à 48 kHz.
public func rendreChant(_ placements: [Placement], audios: [[Float]], echantillons: Int,
                        reglages r: ReglagesChant = ReglagesChant()) -> RenduChant {
  precondition(placements.count == audios.count)
  let sr = frequenceRendu
  let analyses = audios.map { analyserSyllabe($0, frequence: sr) }
  let nPhrases = (placements.map(\.syllabe.phrase).max() ?? -1) + 1
  var complet = [Float](repeating: 0, count: echantillons)
  var phrases = [[Float]](repeating: [Float](repeating: 0, count: echantillons), count: nPhrases)
  // Fenêtres [a, b] de chaque syllabe (s).
  var a = placements.indices.map { i in max(0, placements[i].debut - Double(analyses[i].voyelle.lowerBound) / sr) }
  var b = placements.map(\.fin)
  for i in 1..<max(1, placements.count) where a[i] < b[i - 1] {
    let coupe = max(a[i], placements[i - 1].debut + 0.05)
    b[i - 1] = min(b[i - 1], coupe)
    a[i] = max(a[i], coupe)
  }
  var voyelles: [ClosedRange<Double>] = []
  for (i, p) in placements.enumerated() {
    let an = analyses[i]
    let debut = Int((a[i] * sr).rounded())
    let L = min(echantillons, Int((b[i] * sr).rounded())) - debut
    guard L > 16, !an.audio.isEmpty else { voyelles.append(a[i]...max(a[i], b[i])); continue }
    // Attaque et coda gardent leur durée naturelle ; on les comprime
    // seulement si la note est trop courte.
    let ca = Double(an.voyelle.lowerBound), cc = Double(an.audio.count - an.voyelle.upperBound)
    let vl = Double(an.voyelle.count)
    let minV = 0.04 * sr
    var k = 1.0
    if Double(L) - ca - cc < minV { k = max(0.3, (Double(L) - minV) / max(1, ca + cc)) }
    var ca2 = ca * k, cc2 = cc * k
    if ca2 + cc2 > Double(L) - 1 { let f = (Double(L) - 1) / (ca2 + cc2); ca2 *= f; cc2 *= f }
    let voutL = Double(L) - ca2 - cc2
    let versSource: (Int) -> Double = { o in
      let o = Double(o)
      if o < ca2 { return ca2 > 0 ? o * ca / ca2 : 0 }
      if o < ca2 + voutL { return ca + (o - ca2) * vl / voutL }
      return Double(an.voyelle.upperBound) + (o - ca2 - voutL) * (cc2 > 0 ? cc / cc2 : 0)
    }
    let prec: Double? = i > 0 && p.debut - placements[i - 1].fin < 0.25 ? placements[i - 1].notes.last?.hauteur : nil
    let h = courbe(p, precedente: prec, r)
    let cible: (Int) -> Double? = { o in hertz(h(Double(debut + o) / sr) + r.transposition) }
    var y = psola(an.audio, marques: an.marques, longueur: L, versSource: versSource, cible: cible, frequence: sr)
    // Fondus : 3 ms en entrée, 8 ms en sortie (pas de clic).
    let fe = min(L / 2, Int(0.003 * sr)), fs = min(L / 2, Int(0.008 * sr))
    for j in 0..<fe { y[j] *= Float(j) / Float(fe) }
    for j in 0..<fs { y[L - 1 - j] *= Float(j) / Float(fs) }
    for j in 0..<L {
      complet[debut + j] += y[j]
      phrases[p.syllabe.phrase][debut + j] += y[j]
    }
    voyelles.append((Double(debut) + ca2) / sr...(Double(debut) + ca2 + voutL) / sr)
  }
  if r.respirations {
    var hasard = Hasard(graine: 0xB4EA_7E)
    var finPrecedente = 0.0
    for (i, p) in placements.enumerated() {
      defer { finPrecedente = b[i] }
      guard i == 0 || p.syllabe.phrase != placements[i - 1].syllabe.phrase else { continue }
      let silence = a[i] - finPrecedente
      guard silence >= 0.45 else { continue }
      let duree = min(0.3, silence * 0.45)
      let fin = a[i] - 0.1
      let souffle = respiration(duree: duree, hasard: &hasard)
      let d = Int(((fin - duree) * sr).rounded())
      for j in souffle.indices where d + j >= 0 && d + j < echantillons {
        complet[d + j] += souffle[j]
        phrases[p.syllabe.phrase][d + j] += souffle[j]
      }
    }
  }
  // Pas de normalisation : on ne baisse que si ça dépasse −1 dBFS.
  let crete = complet.reduce(Float(0)) { max($0, abs($1)) }
  var gain: Float = 1
  if crete > 0.891 {
    gain = 0.891 / crete
    for j in complet.indices { complet[j] *= gain }
    for k in phrases.indices { for j in phrases[k].indices { phrases[k][j] *= gain } }
  }
  return RenduChant(complet: complet, phrases: phrases, voyelles: voyelles, placements: placements, gain: gain)
}

/// Une inspiration : souffle filtré (500 Hz – 5 kHz environ), à −34 dBFS crête.
func respiration(duree: Double, hasard: inout Hasard) -> [Float] {
  let n = Int(duree * frequenceRendu)
  var y = [Float](repeating: 0, count: n)
  var bas: Float = 0, haut: Float = 0, precedent: Float = 0
  for i in 0..<n {
    let bruit = hasard.signe()
    bas += 0.45 * (bruit - bas)                  // passe-bas ~5 kHz
    haut = 0.94 * (haut + bas - precedent)        // passe-haut ~500 Hz
    precedent = bas
    let t = Double(i) / Double(n)
    let env = t < 0.6 ? douceur(t / 0.6) : douceur((1 - t) / 0.4)
    y[i] = haut * Float(env)
  }
  let crete = y.reduce(Float(0)) { max($0, abs($1)) }
  let cible: Float = 0.02
  return crete > 0 ? y.map { $0 * cible / crete } : y
}
