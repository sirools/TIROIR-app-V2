import XCTest
@testable import ChantCore

final class AudioTests: XCTestCase {
  func testWAV24EnTeteEtLongueurExacte() throws {
    let x = (0..<48_001).map { Float(sin(Double($0) * 0.01)) * 0.5 }
    let d = wav24(x)
    XCTAssertEqual(d.count, 44 + 48_001 * 3)
    let b = [UInt8](d)
    XCTAssertEqual(String(bytes: b[0..<4], encoding: .ascii), "RIFF")
    XCTAssertEqual(Int(b[22]), 1) // mono
    XCTAssertEqual(Int(b[24]) | Int(b[25]) << 8 | Int(b[26]) << 16, 48_000)
    XCTAssertEqual(Int(b[34]), 24)
    let relu = try lireWAV(d)
    XCTAssertEqual(relu.echantillons.count, x.count)
    XCTAssertEqual(relu.frequence, 48_000)
    for i in stride(from: 0, to: x.count, by: 997) { XCTAssertEqual(relu.echantillons[i], x[i], accuracy: 1e-6) }
  }

  func testReechantillonnageGardeLaFrequence() {
    let f = 440.0
    let x = (0..<22_050).map { Float(sin(2 * .pi * f * Double($0) / 22_050)) }
    let y = reechantillonner(x, de: 22_050, vers: 48_000)
    XCTAssertEqual(y.count, 48_000)
    // Passages par zéro montants sur une seconde ≈ 440.
    var n = 0
    for i in 1000..<47_000 where y[i - 1] < 0 && y[i] >= 0 { n += 1 }
    XCTAssertEqual(Double(n) / (46_000.0 / 48_000.0), 440, accuracy: 2)
  }

  func testNomsDeNotes() {
    XCTAssertEqual(nomDeNote(60), "C4")
    XCTAssertEqual(nomDeNote(62), "D4")
    XCTAssertEqual(noteDepuisNom("D4"), 62)
    XCTAssertEqual(noteDepuisNom("Eb3"), 51)
    XCTAssertEqual(noteDepuisNom("f#2"), 42)
    XCTAssertNil(noteDepuisNom("H2"))
  }
}

final class HauteurTests: XCTestCase {
  func testYINTrouveUneNoteTenue() {
    let x = voixSynthetique([Note(debut: 0.1, duree: 0.8, hauteur: 57)], duree: 1)
    let t = suivreHauteur(x, frequence: 48_000)
    let voisees = t.filter { $0.temps > 0.2 && $0.temps < 0.8 }.compactMap(\.f0)
    XCTAssertGreaterThan(voisees.count, 100)
    for f in voisees { XCTAssertEqual(cents(midi(f), 57), 0, accuracy: 5) }
    XCTAssertTrue(t.filter { $0.temps < 0.05 || $0.temps > 0.95 }.allSatisfy { $0.f0 == nil })
  }

  func testNotesSilencesEtReattaques() {
    let attendu = [
      Note(debut: 0.20, duree: 0.30, hauteur: 55),
      Note(debut: 0.55, duree: 0.30, hauteur: 59), // collée par un court silence
      Note(debut: 0.90, duree: 0.25, hauteur: 59), // même hauteur, réattaquée
      Note(debut: 1.60, duree: 0.50, hauteur: 62), // après une respiration
    ]
    let x = voixSynthetique(attendu, duree: 2.5)
    let m = extraireMelodie(x, frequence: 48_000)
    XCTAssertEqual(m.notes.count, 4, "\(m.notes)")
    for (a, b) in zip(m.notes, attendu) {
      XCTAssertEqual(a.hauteur, b.hauteur)
      XCTAssertEqual(a.debut, b.debut, accuracy: 0.03)
      XCTAssertEqual(a.fin, b.fin, accuracy: 0.03)
    }
    XCTAssertEqual(m.echantillons, 120_000)
    XCTAssertEqual(phrasesDeNotes(m.notes).map(\.count), [3, 1])
  }

  func testChangementDeHauteurSansSilence() {
    let x = voixSynthetique([Note(debut: 0.1, duree: 0.4, hauteur: 60)], duree: 1)
      .enumerated().map { $0.element } // première note
    let y = voixSynthetique([Note(debut: 0.5, duree: 0.4, hauteur: 64)], duree: 1)
    let somme = zip(x, y).map { $0 + $1 }
    let notes = extraireMelodie(somme, frequence: 48_000).notes
    XCTAssertEqual(notes.map(\.hauteur), [60, 64])
  }

  func testQuantificationLegere() {
    let grille = 60.0 / 90 / 4
    let n = [Note(debut: grille * 2 + 0.03, duree: grille * 3, hauteur: 60)]
    XCTAssertEqual(quantifier(n, tempo: 90, force: 0), n)
    let q = quantifier(n, tempo: 90, force: 0.5)[0]
    XCTAssertEqual(q.debut, grille * 2 + 0.015, accuracy: 1e-9)
    let plein = quantifier(n, tempo: 90, force: 1)[0]
    XCTAssertEqual(plein.debut, grille * 2, accuracy: 1e-9)
  }

  func testAjusterPhrases() {
    let n = [0.0, 0.5, 2.0, 2.4, 4.0].map { Note(debut: $0, duree: 0.3, hauteur: 60) }
    let g = phrasesDeNotes(n)
    XCTAssertEqual(g, [[0, 1], [2, 3], [4]])
    XCTAssertEqual(ajusterPhrases(g, notes: n, nombre: 2), [[0, 1, 2, 3], [4]]) // le plus petit silence (1,2 s) est recollé
    XCTAssertEqual(ajusterPhrases(g, notes: n, nombre: 4).count, 4)
  }
}
