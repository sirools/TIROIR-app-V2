// Une voix de synthèse rudimentaire (source glottique + trois formants,
// bruit pour les consonnes sourdes), sans Apple : sert aux tests et à
// essayer la chaîne entière sous Linux. Ce n'est pas la voix de Torix.
import Foundation

public struct VoixDeTest {
  public enum Onde { case impulsions, douce }
  public var f0: Double = 115
  /// `.douce` : onde glottique de Rosenberg (plus proche d'une vraie voix
  /// qu'un train d'impulsions : son énergie est surtout dans les graves).
  public var onde: Onde = .impulsions
  /// Irrégularités d'une vraie voix : dérive de hauteur (part de f0 sur la
  /// syllabe), gigue d'une période à l'autre, bande des formants.
  public var derive = 0.08
  public var gigue = 0.0
  public var bande = 1.0
  public init() {}

  static let formants: [Character: (Double, Double, Double)] = [
    "a": (800, 1300, 2600), "e": (450, 1900, 2600), "é": (400, 2000, 2700), "è": (550, 1800, 2600),
    "i": (300, 2300, 3000), "o": (500, 900, 2500), "u": (330, 800, 2300), "y": (300, 1750, 2400),
  ]
  static let sourdes = Set("cfhkpqstxʃ")
  static let sonores = Set("bdgjlmnrvwzʒ")

  /// Dit une syllabe (texte orthographique), à 48 kHz.
  public func dire(_ s: Syllabe) -> [Float] {
    let sr = frequenceRendu
    var hasard = Hasard(graine: UInt64(truncatingIfNeeded: s.texte.unicodeScalars.reduce(7) { $0 &* 31 &+ Int($1.value) }))
    let lettres = Array(s.texte.lowercased())
    let premiereVoyelle = lettres.firstIndex { Self.formants[$0] != nil } ?? lettres.count
    let derniereVoyelle = lettres.lastIndex { Self.formants[$0] != nil } ?? -1
    let voyelle = premiereVoyelle < lettres.count ? lettres[premiereVoyelle] : "a"
    let (f1, f2, f3) = Self.formants[voyelle] ?? (700, 1200, 2500)
    var out: [Float] = []
    func bruit(_ d: Double) { out += (0..<Int(d * sr)).map { _ in hasard.signe() * 0.08 } }
    func voise(_ d: Double, _ f: (Double, Double, Double), gain: Double) {
      let n = Int(d * sr)
      var phase = 0.0
      var r = [Resonateur(f.0, 90 * bande, sr), Resonateur(f.1, 110 * bande, sr), Resonateur(f.2, 150 * bande, sr)]
      var giguePeriode = 0.0
      for i in 0..<n {
        let t = Double(i) / Double(n)
        let f = f0 * (1 + derive / 2 - derive * t) * (1 + giguePeriode) // intonation parlée qui descend
        let avant = phase
        phase += f / sr
        var src = 0.0
        if phase >= 1 {
          phase -= 1
          if onde == .impulsions { src = 1 }
          giguePeriode = gigue * Double(hasard.signe())
        }
        if onde == .douce {
          // Dérivée de l'onde de Rosenberg (ouverture 60 %, fermeture 25 %).
          func g(_ p: Double) -> Double {
            p < 0.6 ? 0.5 * (1 - cos(.pi * p / 0.6)) : p < 0.85 ? cos(.pi / 2 * (p - 0.6) / 0.25) : 0
          }
          src = (g(phase) - g(avant < phase ? avant : 0)) * 8
        }
        var v = src
        for k in r.indices { v = r[k].filtrer(v) }
        let env = min(1, Double(i) / (0.008 * sr), Double(n - i) / (0.01 * sr))
        out.append(Float(v * gain * env))
      }
    }
    for c in lettres[..<premiereVoyelle] {
      if Self.sourdes.contains(c) { bruit(0.045) } else if Self.sonores.contains(c) { voise(0.04, (300, 1200, 2500), gain: 0.4) }
    }
    voise(0.18, (f1, f2, f3), gain: 1)
    if derniereVoyelle >= 0 {
      for c in lettres[(derniereVoyelle + 1)...] {
        if Self.sourdes.contains(c) { bruit(0.04) } else if Self.sonores.contains(c) { voise(0.04, (300, 1200, 2500), gain: 0.4) }
      }
    }
    let crete = out.reduce(Float(0)) { max($0, abs($1)) }
    return crete > 0 ? out.map { $0 * 0.5 / crete } : out
  }
}

struct Resonateur {
  var a, b, c: Double
  var y1 = 0.0, y2 = 0.0
  init(_ f: Double, _ bande: Double, _ sr: Double) {
    let r = exp(-.pi * bande / sr)
    b = 2 * r * cos(2 * .pi * f / sr)
    c = -r * r
    a = 1 - b - c
  }
  mutating func filtrer(_ x: Double) -> Double {
    let y = a * x + b * y1 + c * y2
    y2 = y1; y1 = y
    return y
  }
}
