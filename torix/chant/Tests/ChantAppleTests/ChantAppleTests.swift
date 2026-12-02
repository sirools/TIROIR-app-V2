// Tests de la couche Apple (Mac seulement) : la vraie voix d'Apple, la
// darija passée en API, la lecture d'un M4A comme celui du dictaphone, et
// une phrase test chantée de bout en bout. Si la variable
// TORIX_CHANT_EXPORTS est posée, les WAV produits y sont écrits (écoute).
#if canImport(AVFoundation)
import AVFoundation
import ChantCore
import XCTest
@testable import ChantApple

final class ChantAppleTests: XCTestCase {
  func testLesVoixSiriSontEcartees() {
    let v = SyntheseApple.voixDisponibles(langue: "fr-FR")
    XCTAssertFalse(v.contains { $0.identifier.lowercased().contains("siri") })
    if let premiere = v.first { XCTAssertFalse(premiere.identifier.contains(".eloquence."), premiere.identifier) }
  }

  private func voix(_ l: Langue) throws -> AVSpeechSynthesisVoice {
    guard let v = SyntheseApple.voixParDefaut(pour: l) else { throw XCTSkip("Aucune voix \(l.langueVoix) installée sur ce Mac.") }
    print("Voix \(l.rawValue) : \(v.name) (\(v.language), \(v.identifier))")
    return v
  }

  private func exporterSiDemande(_ r: ResultatChant, _ m: Melodie, titre: String, langue: Langue) throws {
    guard let d = ProcessInfo.processInfo.environment["TORIX_CHANT_EXPORTS"] else { return }
    try exporter(r.rendu, melodie: m, titre: titre, langue: langue, dossier: URL(fileURLWithPath: d))
  }

  /// Écrit le son brut de chaque syllabe (tel que la voix d'Apple le dit,
  /// avant tout traitement), pour reproduire un défaut hors du Mac.
  private func exporterSyllabesBrutes(_ placements: [Placement], _ s: SyntheseApple, langue: Langue) async throws {
    guard let d = ProcessInfo.processInfo.environment["TORIX_CHANT_EXPORTS"] else { return }
    let dossier = URL(fileURLWithPath: d).appendingPathComponent("syllabes-brutes")
    try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
    for (i, p) in placements.enumerated() {
      let x = try await s.dire(p.syllabe)
      let nom = String(format: "%@_%02d_%@.wav", langue.rawValue, i + 1, slug(p.syllabe.texte))
      try wav24(x).write(to: dossier.appendingPathComponent(nom))
    }
  }

  func testUneSyllabeFrancaiseADeLaVoyelle() async throws {
    let s = SyntheseApple(voix: try voix(.francais))
    let x = try await s.dire(Syllabe(texte: "cri", phrase: 0, mot: 0))
    XCTAssertGreaterThan(x.count, Int(0.05 * frequenceRendu))
    let an = analyserSyllabe(x)
    XCTAssertGreaterThan(an.marques.filter(\.voisee).count, 5, "aucune période voisée trouvée dans « cri »")
    XCTAssertGreaterThan(an.voyelle.lowerBound, 0, "la consonne « cr » devrait précéder la voyelle")
  }

  func testDarijaPrononceeEnAPI() async throws {
    let s = SyntheseApple(voix: try voix(.darija))
    for syl in decouperParoles("3la l7en-nach mezyan", langue: .darija).flatMap({ $0 }) {
      let x = try await s.dire(syl)
      XCTAssertGreaterThan(x.count, Int(0.05 * frequenceRendu), "« \(syl.texte) » [\(syl.ipa ?? "")] n’a rien donné")
    }
  }

  func testLectureDUnM4AAuEchantillonPres() throws {
    let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("torix-m4a-\(UUID().uuidString)")
    try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
    defer { try? FileManager.default.removeItem(at: dossier) }
    let url = dossier.appendingPathComponent("memo.m4a")
    let n = 48_000 * 2 + 123
    do {
      let f = try AVAudioFile(forWriting: url, settings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48_000, AVNumberOfChannelsKey: 1],
                              commonFormat: .pcmFormatFloat32, interleaved: false)
      let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: AVAudioFrameCount(n))!
      b.frameLength = AVAudioFrameCount(n)
      for i in 0..<n {
        // Silence, puis un la 220 Hz qui commence pile à 0,5 s.
        b.floatChannelData![0][i] = i >= 24_000 ? Float(0.4 * sin(2 * Double.pi * 220 * Double(i - 24_000) / 48_000)) : 0
      }
      try f.write(from: b)
    }
    let x = try chargerAudio(url)
    XCTAssertEqual(x.count, n, "la durée lue doit être exactement celle enregistrée (décalage AAC retiré)")
    let debut = x.firstIndex { abs($0) > 0.02 } ?? 0
    XCTAssertEqual(Double(debut) / 48_000, 0.5, accuracy: 0.002, "l’attaque doit tomber au même endroit")
    let m = extraireMelodie(x, frequence: frequenceRendu)
    XCTAssertEqual(m.notes.map(\.hauteur), [57])
    XCTAssertEqual(m.echantillons, n)
  }

  /// Livrable 2 : une phrase test chantée en français, juste à 20 cents près.
  func testPhraseTestChanteeEnFrancais() async throws {
    let s = SyntheseApple(voix: try voix(.francais))
    let notes = [
      Note(debut: 0.50, duree: 0.30, hauteur: 50), Note(debut: 0.85, duree: 0.30, hauteur: 52),
      Note(debut: 1.20, duree: 0.30, hauteur: 53), Note(debut: 1.55, duree: 0.30, hauteur: 55),
      Note(debut: 1.90, duree: 0.30, hauteur: 57), Note(debut: 2.25, duree: 0.90, hauteur: 55),
    ]
    let m = Melodie(notes: notes, duree: 4)
    let al = aligner(decouperParoles("Le cri-quet cro-que le grillon", langue: .francais), sur: notes)
    // Le · cri · quet · cro · que · le · gril · lon : 8 syllabes sur 6 notes
    // (les deux plus longues sont coupées).
    XCTAssertEqual(al.placements.count, 8)
    try await exporterSyllabesBrutes(al.placements, s, langue: .francais)
    let r = try await chanterAvecApple(al.placements, melodie: m, synthese: s, reglages: ReglagesChant())
    print(r.rapport.resume)
    XCTAssertEqual(r.rendu.complet.count, m.echantillons)
    XCTAssertTrue(r.avertissements.isEmpty, r.avertissements.joined(separator: "\n"))
    XCTAssertGreaterThanOrEqual(r.rapport.mesurees.count, 6, r.rapport.resume)
    XCTAssertTrue(r.rapport.horsTolerance.isEmpty, r.rapport.resume)
    try exporterSiDemande(r, m, titre: "phrase test", langue: .francais)
  }

  func testPhraseTestChanteeEnDarija() async throws {
    let s = SyntheseApple(voix: try voix(.darija))
    let notes = (0..<5).map { Note(debut: 0.5 + Double($0) * 0.4, duree: 0.35, hauteur: [50, 53, 55, 53, 50][$0]) }
    let m = Melodie(notes: notes, duree: 3.5)
    let al = aligner(decouperParoles("3la sar-din mez-yan", langue: .darija), sur: notes)
    try await exporterSyllabesBrutes(al.placements, s, langue: .darija)
    let r = try await chanterAvecApple(al.placements, melodie: m, synthese: s, reglages: ReglagesChant())
    print(r.rapport.resume)
    XCTAssertEqual(r.rendu.complet.count, m.echantillons)
    XCTAssertTrue(r.rapport.horsTolerance.isEmpty, r.rapport.resume)
    try exporterSiDemande(r, m, titre: "phrase test", langue: .darija)
  }
}
#endif
