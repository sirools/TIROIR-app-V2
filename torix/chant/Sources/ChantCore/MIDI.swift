// Fichiers MIDI standard. Écriture : format 0, 480 pas par noire, tempo du
// projet (90 BPM), une note par note extraite ; le tick 0 est le premier
// échantillon de la voix de référence. Lecture : formats 0 et 1, carte des
// tempos, toutes pistes confondues, ramené à une ligne monophonique.
import Foundation

public enum ErreurMIDI: Error, CustomStringConvertible {
  case illisible(String)
  public var description: String {
    switch self { case .illisible(let m): return "MIDI illisible : \(m)" }
  }
}

public let pasParNoire = 480

public func fichierMIDI(_ notes: [Note], tempo: Double, titre: String = "Torix") -> Data {
  let microsParNoire = UInt32((60_000_000 / tempo).rounded())
  func ticks(_ s: Double) -> Int { Int((s * tempo / 60 * Double(pasParNoire)).rounded()) }
  var evenements: [(tick: Int, ordre: Int, octets: [UInt8])] = []
  for n in notes {
    let h = UInt8(max(0, min(127, Int(n.hauteur.rounded()))))
    let a = ticks(n.debut), b = max(a + 1, ticks(n.fin))
    evenements.append((a, 1, [0x90, h, 100]))
    evenements.append((b, 0, [0x80, h, 0])) // à tick égal, l'extinction passe avant
  }
  evenements.sort { ($0.tick, $0.ordre) < ($1.tick, $1.ordre) }
  var piste: [UInt8] = []
  let nom = Array(titre.utf8.prefix(120))
  piste += [0x00, 0xFF, 0x03, UInt8(nom.count)] + nom
  piste += [0x00, 0xFF, 0x51, 0x03, UInt8(microsParNoire >> 16 & 0xFF), UInt8(microsParNoire >> 8 & 0xFF), UInt8(microsParNoire & 0xFF)]
  piste += [0x00, 0xFF, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] // 4/4
  var dernier = 0
  for e in evenements {
    piste += longueurVariable(e.tick - dernier) + e.octets
    dernier = e.tick
  }
  piste += [0x00, 0xFF, 0x2F, 0x00]
  var d: [UInt8] = Array("MThd".utf8) + [0, 0, 0, 6, 0, 0, 0, 1, UInt8(pasParNoire >> 8), UInt8(pasParNoire & 0xFF)]
  d += Array("MTrk".utf8) + gros32(UInt32(piste.count)) + piste
  return Data(d)
}

private func gros32(_ v: UInt32) -> [UInt8] { [UInt8(v >> 24), UInt8(v >> 16 & 0xFF), UInt8(v >> 8 & 0xFF), UInt8(v & 0xFF)] }

func longueurVariable(_ v: Int) -> [UInt8] {
  var v = max(0, v)
  var o: [UInt8] = [UInt8(v & 0x7F)]
  v >>= 7
  while v > 0 { o.insert(UInt8(v & 0x7F) | 0x80, at: 0); v >>= 7 }
  return o
}

public struct MelodieMIDI {
  public var notes: [Note]
  public var tempo: Double
}

public func lireMIDI(_ data: Data) throws -> MelodieMIDI {
  let b = [UInt8](data)
  func u32(_ i: Int) -> Int { Int(b[i]) << 24 | Int(b[i + 1]) << 16 | Int(b[i + 2]) << 8 | Int(b[i + 3]) }
  guard b.count >= 14, String(bytes: b[0..<4], encoding: .ascii) == "MThd" else { throw ErreurMIDI.illisible("pas d’en-tête MThd") }
  let division = Int(b[12]) << 8 | Int(b[13])
  guard division & 0x8000 == 0, division > 0 else { throw ErreurMIDI.illisible("division SMPTE non prise en charge") }
  var tempos: [(tick: Int, micros: Int)] = []
  var brutes: [(debut: Int, fin: Int, hauteur: Int)] = []
  var i = 8 + u32(4)
  while i + 8 <= b.count {
    let id = String(bytes: b[i..<i + 4], encoding: .ascii)
    let taille = u32(i + 4)
    var p = i + 8
    let finPiste = min(b.count, p + taille)
    i = p + taille
    guard id == "MTrk" else { continue }
    var tick = 0, statut: UInt8 = 0
    var ouvertes: [Int: Int] = [:]
    func lireLV() -> Int {
      var v = 0
      while p < finPiste { let c = b[p]; p += 1; v = v << 7 | Int(c & 0x7F); if c & 0x80 == 0 { break } }
      return v
    }
    while p < finPiste {
      tick += lireLV()
      guard p < finPiste else { break }
      var s = b[p]
      if s & 0x80 != 0 { p += 1; if s < 0xF0 { statut = s } } else { s = statut }
      switch s {
      case 0xFF:
        guard p < finPiste else { break }
        let type = b[p]; p += 1
        let l = lireLV()
        if type == 0x51, l == 3, p + 2 < finPiste { tempos.append((tick, Int(b[p]) << 16 | Int(b[p + 1]) << 8 | Int(b[p + 2]))) }
        p += l
      case 0xF0, 0xF7: p += lireLV()
      default:
        let type = s & 0xF0
        let n1 = p < finPiste ? Int(b[p]) : 0
        let n2 = p + 1 < finPiste ? Int(b[p + 1]) : 0
        p += (type == 0xC0 || type == 0xD0) ? 1 : 2
        if type == 0x90, n2 > 0 {
          if let d = ouvertes[n1] { brutes.append((d, tick, n1)) }
          ouvertes[n1] = tick
        } else if type == 0x80 || (type == 0x90 && n2 == 0), let d = ouvertes.removeValue(forKey: n1) {
          brutes.append((d, tick, n1))
        }
      }
    }
  }
  tempos.sort { $0.tick < $1.tick }
  if tempos.first?.tick != 0 { tempos.insert((0, 500_000), at: 0) }
  func secondes(_ t: Int) -> Double {
    var s = 0.0
    for (k, tp) in tempos.enumerated() {
      let suivant = k + 1 < tempos.count ? tempos[k + 1].tick : Int.max
      if t <= tp.tick { break }
      s += Double(min(t, suivant) - tp.tick) * Double(tp.micros) / 1e6 / Double(division)
    }
    return s
  }
  brutes.sort { $0.debut < $1.debut }
  var notes: [Note] = []
  for r in brutes where r.fin > r.debut {
    let d = secondes(r.debut), f = secondes(r.fin)
    if let dernier = notes.last, dernier.fin > d { // monophonie : on coupe la précédente
      if d - dernier.debut < 0.01 { notes.removeLast() } else { notes[notes.count - 1].duree = d - dernier.debut }
    }
    notes.append(Note(debut: d, duree: f - d, hauteur: Double(r.hauteur)))
  }
  let tempo = 60_000_000 / Double(tempos.last(where: { $0.tick == 0 })?.micros ?? 500_000)
  return MelodieMIDI(notes: notes, tempo: (tempo * 1000).rounded() / 1000)
}
