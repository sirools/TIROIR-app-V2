import Foundation
@testable import ChantCore

/// Une « voix » de test : train d'impulsions filtré, avec harmoniques,
/// à la hauteur demandée ; zéro entre les notes.
func voixSynthetique(_ notes: [Note], duree: Double, frequence: Double = 48_000, glissement: Double = 0) -> [Float] {
  var x = [Float](repeating: 0, count: Int(duree * frequence))
  for n in notes {
    let a = Int(n.debut * frequence), b = min(x.count, Int(n.fin * frequence))
    var phase = 0.0
    for i in a..<b {
      let t = Double(i - a) / frequence
      let f = hertz(n.hauteur + glissement * t)
      phase += 2 * .pi * f / frequence
      var v = 0.0
      for h in 1...6 { v += sin(Double(h) * phase) / Double(h) }
      let env = min(1, t / 0.01, (n.fin - Double(i) / frequence) / 0.01)
      x[i] = Float(0.3 * v * env)
    }
  }
  return x
}
