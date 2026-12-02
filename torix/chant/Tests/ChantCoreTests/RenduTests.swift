import XCTest
@testable import ChantCore

final class RenduTests: XCTestCase {
  func testPSOLAChangeLaHauteurEtLaDureeSansToucherAuTimbre() {
    let source = VoixDeTest().dire(Syllabe(texte: "a", phrase: 0, mot: 0)) // ~115 Hz, 0,18 s
    let an = analyserSyllabe(source)
    XCTAssertGreaterThan(an.marques.filter(\.voisee).count, 15)
    let L = Int(0.6 * frequenceRendu)
    let y = psola(source, marques: an.marques, longueur: L,
                  versSource: { Double($0) * Double(source.count) / Double(L) }, cible: { _ in 196 }, frequence: frequenceRendu)
    let f = suivreHauteur(y, frequence: frequenceRendu).filter { $0.temps > 0.1 && $0.temps < 0.5 }.compactMap(\.f0)
    XCTAssertGreaterThan(f.count, 50)
    let moyenne = f.map(midi).reduce(0, +) / Double(f.count)
    XCTAssertEqual(cents(moyenne, midi(196)), 0, accuracy: 10)
  }

  func testAnalyseTrouveLaVoyelleApresLaConsonne() {
    let s = VoixDeTest().dire(Syllabe(texte: "cra", phrase: 0, mot: 0))
    let an = analyserSyllabe(s)
    // « c » sourd (45 ms) puis « r » voisé faible (40 ms), puis « a ».
    XCTAssertEqual(Double(an.voyelle.lowerBound) / frequenceRendu, 0.085, accuracy: 0.03)
    XCTAssertEqual(Double(an.voyelle.upperBound) / frequenceRendu, Double(s.count) / frequenceRendu, accuracy: 0.03)
  }

  /// Chaîne complète : mélodie → syllabes → chant → mesure de justesse.
  private func chanter(_ notes: [Note], paroles: String, duree: Double, reglages: ReglagesChant = ReglagesChant()) -> (RenduChant, RapportJustesse, Melodie) {
    let m = Melodie(notes: notes, duree: duree)
    let al = aligner(decouperParoles(paroles, langue: .francais), sur: m.notes)
    let voix = VoixDeTest()
    let r = rendreChant(al.placements, audios: al.placements.map { voix.dire($0.syllabe) }, echantillons: m.echantillons, reglages: reglages)
    return (r, verifierJustesse(r, transposition: reglages.transposition), m)
  }

  func testChantJusteEtCaleSurLaReference() {
    let notes = [
      Note(debut: 0.50, duree: 0.25, hauteur: 50), Note(debut: 0.80, duree: 0.25, hauteur: 52),
      Note(debut: 1.10, duree: 0.25, hauteur: 53), Note(debut: 1.40, duree: 0.80, hauteur: 57),
      Note(debut: 3.00, duree: 0.30, hauteur: 55), Note(debut: 3.35, duree: 0.30, hauteur: 53),
      Note(debut: 3.70, duree: 0.90, hauteur: 50),
    ]
    var reglages = ReglagesChant()
    reglages.respirations = false
    let (r, rapport, m) = chanter(notes, paroles: "Cri-quet cro-quant\nle gril-lon", duree: 5.123, reglages: reglages)
    XCTAssertEqual(r.complet.count, m.echantillons)
    XCTAssertEqual(r.complet.count, Int((5.123 * 48_000).rounded()))
    XCTAssertEqual(r.phrases.count, 2)
    XCTAssertTrue(r.phrases.allSatisfy { $0.count == m.echantillons })
    XCTAssertEqual(rapport.mesurees.count, 7, rapport.resume)
    XCTAssertTrue(rapport.horsTolerance.isEmpty, rapport.resume)
    // Silence avant la première consonne et après la dernière note.
    XCTAssertTrue(r.complet[0..<Int(0.3 * 48_000)].allSatisfy { $0 == 0 })
    XCTAssertTrue(r.complet[Int(4.7 * 48_000)...].allSatisfy { $0 == 0 })
    // La voyelle de chaque syllabe commence sur sa note.
    for (v, p) in zip(r.voyelles, r.placements) { XCTAssertEqual(v.lowerBound, p.debut, accuracy: 0.01) }
    // Les pistes par phrase recomposent le tout.
    for i in stride(from: 0, to: r.complet.count, by: 101) {
      XCTAssertEqual(r.phrases[0][i] + r.phrases[1][i], r.complet[i], accuracy: 1e-6)
    }
  }

  func testMelismeEtVibratoRestentJustes() {
    // « lon » tient trois notes, la dernière longue (vibrato).
    let notes = [Note(debut: 0.2, duree: 0.3, hauteur: 55), Note(debut: 0.55, duree: 0.3, hauteur: 57),
                 Note(debut: 0.85, duree: 0.3, hauteur: 59), Note(debut: 1.15, duree: 1.0, hauteur: 60)]
    let (r, rapport, _) = chanter(notes, paroles: "gril-lon", duree: 2.5)
    XCTAssertEqual(r.placements.map { $0.notes.count }, [1, 3])
    XCTAssertEqual(rapport.mesurees.count, 4, rapport.resume)
    XCTAssertTrue(rapport.horsTolerance.isEmpty, rapport.resume)
  }

  func testTranspositionEtRespiration() {
    var reglages = ReglagesChant()
    reglages.transposition = -12
    let notes = [Note(debut: 0.2, duree: 0.4, hauteur: 62), Note(debut: 1.5, duree: 0.5, hauteur: 64)]
    let (r, rapport, _) = chanter(notes, paroles: "ma\nma", duree: 2.2, reglages: reglages)
    XCTAssertTrue(rapport.horsTolerance.isEmpty, rapport.resume)
    XCTAssertEqual(rapport.mesurees.first?.cible, 50)
    // Une respiration avant la 2e phrase, dans le silence.
    let souffle = r.complet[Int(1.0 * 48_000)..<Int(1.4 * 48_000)]
    XCTAssertGreaterThan(souffle.map(abs).max() ?? 0, 0.005)
    XCTAssertLessThan(souffle.map(abs).max() ?? 1, 0.05)
  }

  func testRienNEcrete() {
    let notes = (0..<6).map { Note(debut: 0.1 + Double($0) * 0.3, duree: 0.28, hauteur: 48) }
    let m = Melodie(notes: notes, duree: 2)
    let al = aligner(decouperParoles("a a a a a a", langue: .francais), sur: notes)
    let fort = al.placements.map { VoixDeTest().dire($0.syllabe).map { $0 * 3 } }
    let r = rendreChant(al.placements, audios: fort, echantillons: m.echantillons)
    XCTAssertLessThanOrEqual(r.complet.map(abs).max()!, 0.8911)
    XCTAssertLessThan(r.gain, 1)
  }
}

final class ExportTests: XCTestCase {
  func testNomsLisibles() {
    XCTAssertEqual(slug("L’hymne du grillon !"), "l-hymne-du-grillon")
    XCTAssertEqual(slug("Été brûlant, cœur"), "ete-brulant-coeur")
    XCTAssertEqual(slug("!!!"), "sans-titre")
    XCTAssertEqual(NomsExport.complet("L’hymne du grillon", .francais, tempo: 90), "torix_l-hymne-du-grillon_fr_complet_90bpm.wav")
    XCTAssertEqual(NomsExport.phrase("Dudul", .darija, 3, tempo: 90), "torix_dudul_ary_p03_90bpm.wav")
    XCTAssertEqual(NomsExport.melodie("Dudul", tempo: 90), "torix_dudul_melodie_90bpm.mid")
    XCTAssertEqual(NomsExport.alignement("Dudul", .francais), "torix_dudul_fr_alignement.json")
  }

  func testExportCompletEtCalage() throws {
    let notes = [Note(debut: 0.3, duree: 0.3, hauteur: 55), Note(debut: 1.2, duree: 0.4, hauteur: 57)]
    let m = Melodie(notes: notes, duree: 1.9876)
    let al = aligner(decouperParoles("cri\nquet", langue: .francais), sur: notes)
    let r = chanter(al.placements, melodie: m, reglages: ReglagesChant()) { VoixDeTest().dire($0) }
    let dossier = FileManager.default.temporaryDirectory.appendingPathComponent("torix-chant-\(UUID().uuidString)")
    defer { try? FileManager.default.removeItem(at: dossier) }
    let urls = try exporter(r.rendu, melodie: m, titre: "Dudul", langue: .francais, dossier: dossier)
    XCTAssertEqual(urls.map(\.lastPathComponent), [
      "torix_dudul_fr_complet_90bpm.wav", "torix_dudul_fr_p01_90bpm.wav", "torix_dudul_fr_p02_90bpm.wav",
      "torix_dudul_melodie_90bpm.mid", "torix_dudul_fr_alignement.json",
    ])
    for u in urls where u.pathExtension == "wav" {
      let son = try lireWAV(Data(contentsOf: u))
      XCTAssertEqual(son.frequence, 48_000)
      XCTAssertEqual(son.echantillons.count, Int((1.9876 * 48_000).rounded()))
    }
    let relu = try melodieDepuisMIDI(Data(contentsOf: urls[3]), dureeReference: m.duree)
    XCTAssertEqual(relu.notes.map(\.hauteur), [55, 57])
    XCTAssertEqual(relu.echantillons, m.echantillons)
    XCTAssertEqual(relu.tempo, 90, accuracy: 0.01)
  }
}

/// Voix irrégulière (onde glottique douce, hauteur qui dérive, gigue,
/// formants étroits) : le « i » de « cri » sur une voix grave avait fait
/// dériver la note de 75 cents avec la vraie voix d'Apple.
final class VoixIrreguliereTests: XCTestCase {
  func testCriMonteJusteDepuisUneVoixGrave() {
    for f0 in [95.0, 105, 115] {
      var v = VoixDeTest()
      v.f0 = f0; v.onde = .douce; v.derive = 0.2; v.gigue = 0.02; v.bande = 0.4
      for cible in [48.0, 52, 55, 57, 60] {
        let notes = [Note(debut: 0.5, duree: 0.3, hauteur: cible)]
        let al = aligner(decouperParoles("cri", langue: .francais), sur: notes)
        let r = chanter(al.placements, melodie: Melodie(notes: notes, duree: 1.2), reglages: ReglagesChant()) { v.dire($0) }
        XCTAssertEqual(r.rapport.mesurees.count, 1, "voix \(f0) Hz → \(nomDeNote(cible))")
        XCTAssertTrue(r.rapport.horsTolerance.isEmpty, "voix \(f0) Hz → \(nomDeNote(cible)) : \(r.rapport.resume)")
      }
    }
  }

  func testYINNeMontePasDOctaveSurUnFormantGrave() {
    // Harmonique 2 renforcée (formant du « i » vers 300 Hz) : on lit 165 Hz, pas 330.
    let x = (0..<48_000).map { i -> Float in
      let w: Double = 2 * Double.pi * 165 * Double(i) / 48_000
      let v: Double = 0.2 * sin(w) + 0.6 * sin(2 * w) + 0.1 * sin(3 * w)
      return Float(v)
    }
    let f = suivreHauteur(x, frequence: 48_000).filter { $0.temps > 0.1 && $0.temps < 0.9 }.compactMap(\.f0)
    XCTAssertGreaterThan(f.count, 100)
    for v in f { XCTAssertEqual(v, 165, accuracy: 2) }
  }
}

/// Un vrai son : « cri » chanté en E3 par Torix (voix Thomas d'Apple),
/// tiré d'un run sur Mac. Le rendu était juste (165 Hz à l'autocorrélation
/// et au spectre) mais YIN lisait 172 Hz, à cause d'un faux creux.
final class VraieVoixTests: XCTestCase {
  func testCriDeThomasSeLitEnE3() throws {
    let url = try XCTUnwrap(Bundle.module.url(forResource: "cri-thomas-e3", withExtension: "wav", subdirectory: "Ressources"))
    let son = try lireWAV(Data(contentsOf: url))
    let f = suivreHauteur(son.echantillons, frequence: son.frequence).filter { $0.temps > 0.05 && $0.temps < 0.18 }.compactMap(\.f0)
    XCTAssertGreaterThan(f.count, 15)
    let moyenne = f.map(midi).reduce(0, +) / Double(f.count)
    XCTAssertEqual(cents(moyenne, 52), 0, accuracy: 10, "lu : \(nomDeNote(moyenne)) \(String(format: "%+.0f", cents(moyenne, 52))) cents")
    for v in f { XCTAssertEqual(cents(midi(v), 52), 0, accuracy: 20) }
  }
}
