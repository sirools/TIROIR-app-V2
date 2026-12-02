// Détection de hauteur par YIN (de Cheveigné et Kawahara, 2002), suivie d'un
// lissage : médiane glissante, correction des sauts d'octave, suppression
// des îlots voisés trop courts. Analyse à 16 kHz, une trame toutes les 5 ms.
import Foundation

public struct TrameHauteur: Equatable {
  /// Centre de la trame, en secondes depuis le début du signal.
  public var temps: Double
  /// Fréquence fondamentale, nil si la trame n'est pas voisée.
  public var f0: Double?
  /// Énergie de la trame en dBFS.
  public var energie: Double
  /// Minimum de la fonction de différence normalisée (0 = parfaitement périodique).
  public var aperiodicite: Double
}

public struct ReglagesHauteur {
  public var fmin: Double = 65
  public var fmax: Double = 1000
  public var frequenceAnalyse: Double = 16_000
  public var fenetre: Double = 0.032
  public var pas: Double = 0.005
  /// Seuil absolu de YIN.
  public var seuil: Double = 0.15
  /// Au-delà, la trame est sourde même si un creux existe.
  public var seuilVoise: Double = 0.3
  /// Trames plus faibles que (maximum − porte) dB : silence.
  public var porte: Double = 40
  public init() {}
}

/// Suit la hauteur d'un signal mono.
public func suivreHauteur(_ signal: [Float], frequence: Double, reglages r: ReglagesHauteur = ReglagesHauteur()) -> [TrameHauteur] {
  let sr = r.frequenceAnalyse
  let x0 = reechantillonner(signal, de: frequence, vers: sr, zeros: 8)
  let w = Int(r.fenetre * sr)
  let tauMax = Int(sr / r.fmin)
  let tauMin = max(2, Int(sr / r.fmax))
  let pas = max(1, Int(r.pas * sr))
  // Trame k centrée sur k·pas : on rembourre devant d'une demi-fenêtre.
  var x = [Float](repeating: 0, count: w / 2)
  x += x0
  x += [Float](repeating: 0, count: w + tauMax + 1)
  let nTrames = x0.isEmpty ? 0 : (x0.count - 1) / pas + 1
  var trames: [TrameHauteur] = []
  trames.reserveCapacity(nTrames)
  var d = [Double](repeating: 0, count: tauMax + 2)
  x.withUnsafeBufferPointer { xp in
    for k in 0..<nTrames {
      let s = k * pas
      var e = 0.0
      for j in 0..<w { let v = Double(xp[s + j]); e += v * v }
      let energie = 10 * log10(e / Double(w) + 1e-12)
      // Fonction de différence et sa version normalisée cumulée.
      var cumul = 0.0
      d[0] = 1
      for tau in 1...tauMax {
        var somme: Float = 0
        for j in 0..<w {
          let diff = xp[s + j] - xp[s + j + tau]
          somme += diff * diff
        }
        cumul += Double(somme)
        d[tau] = cumul > 0 ? Double(somme) * Double(tau) / cumul : 1
      }
      var choisi = -1
      var tau = tauMin
      while tau < tauMax {
        if d[tau] < r.seuil {
          // Le plus bas de toute la zone sous le seuil, pas le premier creux :
          // sur un « i », un faux petit creux précède la vraie période (vu sur
          // la voix Thomas : 172 Hz lus au lieu de 165).
          var fond = tau
          while tau + 1 < tauMax, d[tau + 1] < r.seuil || d[tau + 1] < d[tau] {
            tau += 1
            if d[tau] < d[fond] { fond = tau }
          }
          choisi = fond
          break
        }
        tau += 1
      }
      if choisi < 0 {
        var meilleur = tauMin
        for t in tauMin..<tauMax where d[t] < d[meilleur] { meilleur = t }
        if d[meilleur] < r.seuilVoise { choisi = meilleur }
      }
      // Faux creux voisin : un creux à moins de 8 % deux fois plus profond
      // est la vraie période (ce n'est jamais une octave).
      if choisi > 0 {
        let a = max(tauMin, Int(Double(choisi) * 0.92)), b = min(tauMax - 1, Int(Double(choisi) * 1.08) + 1)
        var fond = choisi
        if a <= b { for t in a...b where d[t] < d[fond] { fond = t } }
        if d[fond] < 0.5 * d[choisi] { choisi = fond }
      }
      // Octave trop haute : quand une harmonique domine (formant du « i »
      // sur la 2e ou 3e harmonique), le premier creux sous le seuil est une
      // fraction de la vraie période. On garde un multiple nettement plus net.
      if choisi > 0 {
        var meilleur = choisi
        for m in 2...3 {
          let centre = choisi * m
          guard centre + 3 < tauMax else { break }
          var t = centre
          for c in (centre - 3)...(centre + 3) where d[c] < d[t] { t = c }
          if d[choisi] > 0.02, d[t] < 0.5 * d[meilleur] { meilleur = t }
        }
        choisi = meilleur
      }
      var f0: Double?
      var aper = 1.0
      if choisi > 0 {
        aper = d[choisi]
        // Interpolation parabolique du creux.
        let a = d[choisi - 1], b = d[choisi], c = d[choisi + 1]
        let den = a - 2 * b + c
        let decal = den != 0 ? 0.5 * (a - c) / den : 0
        let periode = Double(choisi) + max(-1, min(1, decal))
        f0 = sr / periode
      }
      trames.append(TrameHauteur(temps: Double(s) / sr, f0: f0, energie: energie, aperiodicite: aper))
    }
  }
  return lisser(trames, porte: r.porte)
}

func lisser(_ t: [TrameHauteur], porte: Double) -> [TrameHauteur] {
  var out = t
  guard let max = t.map(\.energie).max() else { return out }
  let plancher = Swift.max(-60, max - porte)
  for i in out.indices where out[i].energie < plancher { out[i].f0 = nil }
  // Sauts d'octave : une trame à ~12 demi-tons de la médiane locale y revient.
  let m = out.map { $0.f0.map(midi) }
  for i in out.indices {
    guard let v = m[i] else { continue }
    let voisins = (Swift.max(0, i - 4)...Swift.min(m.count - 1, i + 4)).compactMap { m[$0] }
    guard voisins.count >= 5, let med = mediane(voisins) else { continue }
    let ecart = v - med
    if abs(abs(ecart) - 12) < 2.5 { out[i].f0 = hertz(v - 12 * (ecart > 0 ? 1 : -1)) }
  }
  // Médiane glissante sur 5 trames voisées.
  let m2 = out.map { $0.f0.map(midi) }
  for i in out.indices where m2[i] != nil {
    let voisins = (Swift.max(0, i - 2)...Swift.min(m2.count - 1, i + 2)).compactMap { m2[$0] }
    if voisins.count >= 3, let med = mediane(voisins) { out[i].f0 = hertz(med) }
  }
  // Îlots voisés de moins de 3 trames : bruit.
  var i = 0
  while i < out.count {
    guard out[i].f0 != nil else { i += 1; continue }
    var j = i
    while j < out.count, out[j].f0 != nil { j += 1 }
    if j - i < 3 { for k in i..<j { out[k].f0 = nil } }
    i = j
  }
  return out
}
