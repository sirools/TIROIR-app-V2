// Exports pour Ableton, nommés de façon lisible :
//   torix_<titre>_<langue>_complet_90bpm.wav     toute la voix
//   torix_<titre>_<langue>_p01_90bpm.wav         une phrase (même longueur,
//                                                silence ailleurs : se pose
//                                                au même point de départ)
//   torix_<titre>_melodie_90bpm.mid              la mélodie (notes extraites)
//   torix_<titre>_<langue>_alignement.json       syllabe, début, durée, note
// WAV : 48 kHz, 24 bits, mono, sec, exactement la durée de la référence.
import Foundation

/// « Hymne du grillon ! » → « hymne-du-grillon » (même règle que Torix Voix).
public func slug(_ titre: String) -> String {
  var s = titre.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_FR"))
  s = s.replacingOccurrences(of: "œ", with: "oe").replacingOccurrences(of: "æ", with: "ae").lowercased()
  var out = ""
  var tiret = false
  for c in s.unicodeScalars {
    if ("a"..."z").contains(c) || ("0"..."9").contains(c) { out.unicodeScalars.append(c); tiret = false } else if !tiret, !out.isEmpty { out += "-"; tiret = true }
  }
  while out.hasSuffix("-") { out.removeLast() }
  if out.count > 60 { out = String(out.prefix(60)); while out.hasSuffix("-") { out.removeLast() } }
  return out.isEmpty ? "sans-titre" : out
}

private func bpm(_ tempo: Double) -> String {
  tempo == tempo.rounded() ? "\(Int(tempo))bpm" : String(format: "%.1fbpm", tempo).replacingOccurrences(of: ".", with: "-")
}

public enum NomsExport {
  public static func complet(_ titre: String, _ langue: Langue, tempo: Double) -> String { "torix_\(slug(titre))_\(langue.rawValue)_complet_\(bpm(tempo)).wav" }
  public static func phrase(_ titre: String, _ langue: Langue, _ n: Int, tempo: Double) -> String {
    "torix_\(slug(titre))_\(langue.rawValue)_p\(String(format: "%02d", n))_\(bpm(tempo)).wav"
  }
  public static func melodie(_ titre: String, tempo: Double) -> String { "torix_\(slug(titre))_melodie_\(bpm(tempo)).mid" }
  public static func alignement(_ titre: String, _ langue: Langue) -> String { "torix_\(slug(titre))_\(langue.rawValue)_alignement.json" }
  public static func lecture(_ titre: String) -> String { "torix_\(slug(titre))_lecture.wav" }
}

/// Écrit tous les fichiers ; renvoie leurs adresses, dans l'ordre.
@discardableResult
public func exporter(_ rendu: RenduChant, melodie: Melodie, titre: String, langue: Langue, dossier: URL) throws -> [URL] {
  try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
  var urls: [URL] = []
  func ecrire(_ d: Data, _ nom: String) throws {
    let u = dossier.appendingPathComponent(nom)
    try d.write(to: u, options: .atomic)
    urls.append(u)
  }
  try ecrire(wav24(rendu.complet), NomsExport.complet(titre, langue, tempo: melodie.tempo))
  for (k, p) in rendu.phrases.enumerated() { try ecrire(wav24(p), NomsExport.phrase(titre, langue, k + 1, tempo: melodie.tempo)) }
  try ecrire(fichierMIDI(melodie.notes, tempo: melodie.tempo, titre: titre), NomsExport.melodie(titre, tempo: melodie.tempo))
  try ecrire(try FichierAlignement(titre: titre, langue: langue, melodie: melodie, placements: rendu.placements).json(),
             NomsExport.alignement(titre, langue))
  return urls
}
