// Fichiers WAV. Écriture : PCM 24 bits mono (l'export pour Ableton), avec
// un dither triangulaire reproductible. Lecture : PCM 16/24/32 bits ou
// flottant 32 bits, mono ou multicanal (moyenné en mono).
import Foundation

public enum ErreurWAV: Error, CustomStringConvertible {
  case illisible(String)
  public var description: String {
    switch self { case .illisible(let m): return "WAV illisible : \(m)" }
  }
}

/// Encode un signal mono en WAV PCM 24 bits. Rien n'est normalisé ici :
/// les échantillons au-delà de ±1 sont seulement écrêtés.
public func wav24(_ x: [Float], frequence: Int = Int(frequenceRendu)) -> Data {
  var d = Data()
  d.reserveCapacity(44 + x.count * 3)
  func ajouter32(_ v: UInt32) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
  func ajouter16(_ v: UInt16) { withUnsafeBytes(of: v.littleEndian) { d.append(contentsOf: $0) } }
  let octetsDonnees = UInt32(x.count * 3)
  d.append(contentsOf: Array("RIFF".utf8)); ajouter32(36 + octetsDonnees)
  d.append(contentsOf: Array("WAVE".utf8))
  d.append(contentsOf: Array("fmt ".utf8)); ajouter32(16)
  ajouter16(1) // PCM
  ajouter16(1) // mono
  ajouter32(UInt32(frequence))
  ajouter32(UInt32(frequence * 3))
  ajouter16(3) // octets par trame
  ajouter16(24)
  d.append(contentsOf: Array("data".utf8)); ajouter32(octetsDonnees)
  var hasard = Hasard(graine: 0x7051_C4A7)
  let echelle = 8_388_607.0
  var octets = [UInt8](repeating: 0, count: x.count * 3)
  for (i, v) in x.enumerated() {
    // Dither TPDF d'un bit de poids faible : inaudible, évite la distorsion
    // de quantification sur les fins de notes.
    let dither = Double(hasard.signe() + hasard.signe()) * 0.5
    let e = Int32(max(-8_388_608, min(8_388_607, (Double(v) * echelle + dither).rounded())))
    let u = UInt32(bitPattern: e)
    octets[i * 3] = UInt8(u & 0xFF)
    octets[i * 3 + 1] = UInt8((u >> 8) & 0xFF)
    octets[i * 3 + 2] = UInt8((u >> 16) & 0xFF)
  }
  d.append(contentsOf: octets)
  return d
}

public struct SonWAV {
  public var echantillons: [Float]
  public var frequence: Double
}

public func lireWAV(_ d: Data) throws -> SonWAV {
  let b = [UInt8](d)
  func u32(_ i: Int) -> UInt32 { UInt32(b[i]) | UInt32(b[i + 1]) << 8 | UInt32(b[i + 2]) << 16 | UInt32(b[i + 3]) << 24 }
  func u16(_ i: Int) -> UInt16 { UInt16(b[i]) | UInt16(b[i + 1]) << 8 }
  guard b.count >= 12, String(bytes: b[0..<4], encoding: .ascii) == "RIFF", String(bytes: b[8..<12], encoding: .ascii) == "WAVE" else {
    throw ErreurWAV.illisible("pas d’en-tête RIFF/WAVE")
  }
  var i = 12
  var format = 0, canaux = 0, frequence = 0, bits = 0
  var donnees: Range<Int>?
  while i + 8 <= b.count {
    let id = String(bytes: b[i..<i + 4], encoding: .ascii) ?? ""
    let taille = Int(u32(i + 4))
    let debut = i + 8
    if id == "fmt " {
      format = Int(u16(debut)); canaux = Int(u16(debut + 2)); frequence = Int(u32(debut + 4)); bits = Int(u16(debut + 14))
      if format == 0xFFFE, taille >= 26 { format = Int(u16(debut + 24)) } // WAVE_FORMAT_EXTENSIBLE
    } else if id == "data" {
      donnees = debut..<min(b.count, debut + taille)
    }
    i = debut + taille + (taille & 1)
  }
  guard let r = donnees, canaux > 0, frequence > 0 else { throw ErreurWAV.illisible("morceaux fmt/data manquants") }
  let octetsParEch = bits / 8
  let trames = r.count / (octetsParEch * canaux)
  var x = [Float](repeating: 0, count: trames)
  for t in 0..<trames {
    var somme: Float = 0
    for c in 0..<canaux {
      let p = r.lowerBound + (t * canaux + c) * octetsParEch
      let v: Float
      switch (format, bits) {
      case (1, 16): v = Float(Int16(bitPattern: u16(p))) / 32768
      case (1, 24):
        let brut = Int32(b[p]) | Int32(b[p + 1]) << 8 | Int32(b[p + 2]) << 16
        v = Float((brut << 8) >> 8) / 8_388_608
      case (1, 32): v = Float(Int32(bitPattern: u32(p))) / 2_147_483_648
      case (3, 32): v = Float(bitPattern: u32(p))
      default: throw ErreurWAV.illisible("format \(format), \(bits) bits non pris en charge")
      }
      somme += v
    }
    x[t] = somme / Float(canaux)
  }
  return SonWAV(echantillons: x, frequence: Double(frequence))
}
