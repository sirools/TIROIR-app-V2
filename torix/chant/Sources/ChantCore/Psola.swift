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
        // La marque suivante est là où l'onde ressemble le plus à la période
        // précédente (corrélation), pas au plus grand échantillon : sur une
        // vraie voix, le plus grand pic saute d'une bosse à l'autre et les
        // grains se décaleraient.
        q = max(d.position + t / 2, semblable(x, reference: d.position, autour: d.position + t, rayon: t / 4, demi: t / 2))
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

/// Position, dans [autour − rayon, autour + rayon], dont le voisinage
/// (± demi) ressemble le plus à celui de `reference` (corrélation normalisée).
func semblable(_ x: [Float], reference r: Int, autour c: Int, rayon: Int, demi: Int) -> Int {
  var meilleur = c, score = -Double.infinity
  for q in max(demi, c - rayon)...max(demi, min(x.count - 1 - demi, c + rayon)) {
    var xy = 0.0, yy = 0.0
    for k in -demi..<demi {
      let a = r + k, b = q + k
      guard a >= 0, a < x.count, b >= 0, b < x.count else { continue }
      xy += Double(x[a]) * Double(x[b]); yy += Double(x[b]) * Double(x[b])
    }
    let s = yy > 0 ? xy / yy.squareRoot() : -Double.infinity
    if s > score { score = s; meilleur = q }
  }
  return meilleur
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
    var T = m.periode
    var pasSortie = Double(T)
    var gain: Float = 1
    if m.voisee, let f = cible(o) {
      pasSortie = frequence / f
      // Grain d'au plus une période de sortie de chaque côté : sinon, en
      // montant, la périodicité de la voix d'origine déborde d'un grain sur
      // l'autre et tire la note vers sa hauteur.
      T = max(16, min(T, Int(pasSortie.rounded())))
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
