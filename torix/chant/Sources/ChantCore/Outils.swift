// Petits outils partagés : conversions de hauteur, décibels, hasard
// reproductible (les exports doivent être identiques d'une fois sur l'autre).
import Foundation

/// Fréquence de travail de tout le rendu et de l'export (Ableton : 48 kHz).
public let frequenceRendu: Double = 48_000

/// Hauteur MIDI (69 = la 440) → hertz.
@inlinable public func hertz(_ midi: Double) -> Double { 440 * pow(2, (midi - 69) / 12) }

/// Hertz → hauteur MIDI fractionnaire.
@inlinable public func midi(_ hz: Double) -> Double { 69 + 12 * log2(hz / 440) }

/// Écart en cents entre deux hauteurs MIDI.
@inlinable public func cents(_ mesure: Double, _ cible: Double) -> Double { (mesure - cible) * 100 }

private let nomsDeNotes = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]

/// 62 → « D4 » (convention d'Ableton : le do central, 60, est C3 chez lui ;
/// on garde la convention scientifique, C4 = 60, et on le dit dans la notice).
public func nomDeNote(_ midi: Double) -> String {
  let n = Int(midi.rounded())
  return nomsDeNotes[((n % 12) + 12) % 12] + String(n / 12 - 1)
}

/// « D4 », « Eb3 », « f#2 » → 62, 51, 42. Nil si illisible.
public func noteDepuisNom(_ nom: String) -> Double? {
  let s = nom.trimmingCharacters(in: .whitespaces)
  guard let premier = s.first else { return nil }
  let bases: [Character: Int] = ["C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11]
  guard var n = bases[Character(premier.uppercased())] else { return nil }
  var reste = s.dropFirst()
  while let c = reste.first, c == "#" || c == "b" || c == "♯" || c == "♭" {
    n += (c == "#" || c == "♯") ? 1 : -1
    reste = reste.dropFirst()
  }
  guard let octave = Int(reste) else { return nil }
  return Double(n + (octave + 1) * 12)
}

@inlinable public func decibels(_ amplitude: Double) -> Double { 20 * log10(max(amplitude, 1e-9)) }

/// Générateur pseudo-aléatoire à graine fixe (xorshift64*).
public struct Hasard: RandomNumberGenerator {
  private var etat: UInt64
  public init(graine: UInt64) { etat = graine == 0 ? 0x9E37_79B9_7F4A_7C15 : graine }
  public mutating func next() -> UInt64 {
    etat ^= etat >> 12
    etat ^= etat << 25
    etat ^= etat >> 27
    return etat &* 2_685_821_657_736_338_717
  }
  /// Uniforme dans [-1, 1).
  public mutating func signe() -> Float { Float(Double(next() >> 11) / Double(1 << 53)) * 2 - 1 }
}

/// Valeur efficace d'un extrait.
func valeurEfficace(_ x: ArraySlice<Float>) -> Double {
  guard !x.isEmpty else { return 0 }
  var s = 0.0
  for v in x { s += Double(v) * Double(v) }
  return (s / Double(x.count)).squareRoot()
}

/// Médiane (copie triée ; listes courtes).
func mediane(_ v: [Double]) -> Double? {
  guard !v.isEmpty else { return nil }
  let t = v.sorted()
  return t.count % 2 == 1 ? t[t.count / 2] : (t[t.count / 2 - 1] + t[t.count / 2]) / 2
}

/// Transition douce de 0 à 1.
@inlinable func douceur(_ x: Double) -> Double {
  let t = min(max(x, 0), 1)
  return t * t * (3 - 2 * t)
}
