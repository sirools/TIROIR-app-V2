// Changement de fréquence d'échantillonnage par sinus cardinal fenêtré
// (fenêtre de Hann). Sert à amener la voix de synthèse (22,05 ou 24 kHz
// selon la voix) au 48 kHz de l'export, et la voix de référence au 16 kHz
// de l'analyse de hauteur.
import Foundation

/// - Parameter zeros: passages par zéro de chaque côté du noyau (qualité).
public func reechantillonner(_ x: [Float], de source: Double, vers cible: Double, zeros: Int = 16) -> [Float] {
  guard source != cible, !x.isEmpty else { return x }
  let rapport = cible / source
  let n = Int((Double(x.count) * rapport).rounded())
  let coupure = min(1, rapport) // fraction de la Nyquist source à garder
  let demi = Double(zeros) / coupure
  let demiEntier = Int(demi.rounded(.up))
  // Noyau tabulé : évite des millions d'appels à sin.
  let finesse = 512
  let tailleTable = demiEntier * finesse + 2
  var table = [Double](repeating: 0, count: tailleTable)
  for i in 0..<tailleTable {
    let d = Double(i) / Double(finesse)
    if d >= demi { continue }
    let a = d * coupure
    let sinc = a == 0 ? 1 : sin(.pi * a) / (.pi * a)
    table[i] = sinc * (0.5 + 0.5 * cos(.pi * d / demi)) * coupure
  }
  var y = [Float](repeating: 0, count: n)
  x.withUnsafeBufferPointer { xp in
    table.withUnsafeBufferPointer { tp in
      for i in 0..<n {
        let t = Double(i) / rapport
        let c = Int(t.rounded(.down))
        var acc = 0.0
        let k0 = max(0, c - demiEntier + 1), k1 = min(xp.count - 1, c + demiEntier)
        if k0 <= k1 {
          for k in k0...k1 {
            let p = abs(t - Double(k)) * Double(finesse)
            let j = Int(p)
            if j + 1 >= tailleTable { continue }
            let f = p - Double(j)
            acc += Double(xp[k]) * (tp[j] + (tp[j + 1] - tp[j]) * f)
          }
        }
        y[i] = Float(acc)
      }
    }
  }
  return y
}
