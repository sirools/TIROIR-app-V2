// TD-PSOLA (Moulines et Charpentier, 1990) : changer la hauteur et la durée
// d'une voix sans toucher à son timbre. On découpe la voix en grains de deux
// périodes, centrés sur chaque impulsion glottique, puis on les recolle à
// l'espacement de la hauteur voulue. L'enveloppe spectrale (les formants,
// donc le timbre de Torix) reste celle des grains : pas d'effet « Mickey ».
import Foundation

public struct Marque: Equatable {
  /// Échantillon du centre du grain (une impulsion, si voisé).
  public var position: Int
  /// Demi-longueur du grain = une période (voisé) ou 5 ms (sourd).
  public var periode: Int
  public var voisee: Bool
}

/// Pas des grains sourds (consonnes) : 5 ms à 48 kHz.
let periodeSourde = 240

/// Place les marques de période d'une voix d'après sa courbe de hauteur.
public func marquesDePeriode(_ x: [Float], trames: [TrameHauteur], frequence: Double) -> [Marque] {
  guard !x.isEmpty else { return [] }
  let pas = trames.count > 1 ? trames[1].temps - trames[0].temps : 0.005
  func f0(_ i: Int) -> Double? {
    guard !trames.isEmpty else { return nil }
    let k = min(trames.count - 1, max(0, Int((Double(i) / frequence / pas).rounded())))
    return trames[k].f0
  }
  func pic(_ a: Int, _ b: Int) -> Int {
    let a = max(0, a), b = min(x.count - 1, b)
    guard a <= b else { return min(max(0, a), x.count - 1) }
    var m = a
    for i in a...b where x[i] > x[m] { m = i }
    return m
  }
  var marques: [Marque] = []
  var p = 0
  while p < x.count {
    if let f = f0(p) {
      let t = max(20, Int((frequence / f).rounded()))
      let q: Int
      if let d = marques.last, d.voisee {
        q = max(d.position + t / 2, pic(p - t / 5, p + t / 5))
      } else {
        q = pic(p, p + t - 1)
      }
      guard q < x.count else { break }
      marques.append(Marque(position: q, periode: t, voisee: true))
      p = q + t
    } else {
      marques.append(Marque(position: p, periode: periodeSourde, voisee: false))
      p += periodeSourde
    }
  }
  return marques
}

/// Rend `longueur` échantillons.
/// - Parameters:
///   - versSource: position de sortie → position dans la source (étirement).
///   - cible: position de sortie → fréquence voulue (nil : garder la source).
func psola(_ x: [Float], marques: [Marque], longueur: Int,
           versSource: (Int) -> Double, cible: (Int) -> Double?, frequence: Double) -> [Float] {
  var y = [Float](repeating: 0, count: longueur)
  guard !marques.isEmpty, longueur > 0 else { return y }
  let positions = marques.map { Double($0.position) }
  func plusProche(_ s: Double) -> Int {
    var lo = 0, hi = positions.count - 1
    while lo < hi {
      let mid = (lo + hi) / 2
      if positions[mid] < s { lo = mid + 1 } else { hi = mid }
    }
    if lo > 0, abs(positions[lo - 1] - s) <= abs(positions[lo] - s) { return lo - 1 }
    return lo
  }
  var t = 0.0
  while t < Double(longueur) {
    let o = Int(t)
    let m = marques[plusProche(versSource(o))]
    let T = m.periode
    var pasSortie = Double(T)
    var gain: Float = 1
    if m.voisee, let f = cible(o) {
      pasSortie = frequence / f
      // La somme des fenêtres vaut T / pas : on la ramène à 1 (volume constant).
      gain = Float(min(2, max(0.5, pasSortie / Double(T))))
    }
    let centre = Int(t.rounded())
    for k in -T..<T {
      let s = m.position + k, d = centre + k
      if s < 0 || s >= x.count || d < 0 || d >= longueur { continue }
      let w = 0.5 + 0.5 * cos(Double.pi * Double(k) / Double(T))
      y[d] += x[s] * Float(w) * gain
    }
    t += max(8, pasSortie)
  }
  return y
}
