import XCTest
@testable import ChantCore

final class SyllabesTests: XCTestCase {
  private func fr(_ mot: String) -> [String] { SyllabeurFrancais().syllabes(mot).map(\.texte) }

  func testFrancaisAutomatique() {
    XCTAssertEqual(fr("criquet"), ["cri", "quet"])
    XCTAssertEqual(fr("grillon"), ["gril", "lon"])
    XCTAssertEqual(fr("chanter"), ["chan", "ter"])
    XCTAssertEqual(fr("écrit"), ["é", "crit"])
    XCTAssertEqual(fr("oiseau"), ["oi", "seau"])
    XCTAssertEqual(fr("croquant"), ["cro", "quant"])
    XCTAssertEqual(fr("Crocodile"), ["Cro", "co", "dile"])
    XCTAssertEqual(fr("guitare"), ["gui", "tare"])
    XCTAssertEqual(fr("montagne"), ["mon", "tagne"])
    XCTAssertEqual(fr("obstiné"), ["obs", "ti", "né"])
  }

  func testEMuet() {
    XCTAssertEqual(fr("crique"), ["crique"])
    XCTAssertEqual(fr("criques"), ["criques"])
    XCTAssertEqual(fr("le"), ["le"])
    XCTAssertEqual(SyllabeurFrancais(eMuetChante: true).syllabes("crique").map(\.texte), ["cri", "que"])
  }

  func testParolesTiretsEtPrononciation() {
    let p = decouperParoles("""
      # Dudul — couplet
      Cri-que, cri-quet croque !

      Le grillon quet=kɛ
      """, langue: .francais)
    XCTAssertEqual(p.count, 2)
    XCTAssertEqual(p[0].map(\.texte), ["Cri", "que", "cri", "quet", "croque"])
    XCTAssertEqual(p[0].map(\.mot), [0, 0, 1, 1, 2])
    XCTAssertEqual(p[1].map(\.texte), ["Le", "gril", "lon", "quet"])
    XCTAssertEqual(p[1].last?.ipa, "kɛ")
    XCTAssertEqual(p[1][0].phrase, 1)
  }

  func testArabiziVersAPI() {
    let s = SyllabeurArabizi()
    XCTAssertEqual(s.syllabes("mezyan").map(\.texte), ["mez", "yan"])
    XCTAssertEqual(s.syllabes("mezyan").map(\.ipa), ["məz", "jan"])
    XCTAssertEqual(s.syllabes("3la").map(\.ipa), ["ʕla"])
    XCTAssertEqual(s.syllabes("khobz").map(\.ipa), ["xobz"])
    XCTAssertEqual(s.syllabes("7out").map(\.ipa), ["ħut"])
    XCTAssertEqual(s.syllabes("chhal").map(\.ipa), ["ʃhal"])
    XCTAssertEqual(s.syllabes("Tbib").map(\.ipa), ["tˤbib"])
    XCTAssertEqual(s.syllabes("sardin").map(\.texte), ["sar", "din"])
    XCTAssertEqual(s.syllabes("9al").map(\.ipa), ["qal"])
  }

  func testArabiziMotsSansVoyelleColles() {
    let p = decouperParoles("f ddar l-7en-nach", langue: .darija)
    // « f » n'a pas de voyelle : il se colle à « ddar ». « l- » (article) se
    // colle à la syllabe imposée qui le suit.
    XCTAssertEqual(p[0].map(\.texte), ["f ddar", "l7en", "nach"])
    XCTAssertEqual(p[0].map(\.ipa), ["fddar", "lħən", "naʃ"])
    XCTAssertEqual(p[0].map(\.mot), [0, 1, 1])
  }
}

final class AlignementTests: XCTestCase {
  private func syl(_ t: [String], phrase: Int = 0) -> [Syllabe] { t.enumerated().map { Syllabe(texte: $1, phrase: phrase, mot: $0) } }
  private func notes(_ debuts: [Double], duree: Double = 0.3) -> [Note] { debuts.enumerated().map { Note(debut: $1, duree: duree, hauteur: 60 + Double($0)) } }

  func testAutantDeSyllabesQueDeNotes() {
    let r = alignerPhrase(syl(["cri", "quet", "croque"]), notes([0, 0.4, 0.8]))
    XCTAssertEqual(r.placements.map(\.syllabe.texte), ["cri", "quet", "croque"])
    XCTAssertEqual(r.placements.map { $0.notes.count }, [1, 1, 1])
    XCTAssertEqual(r.placements[2].debut, 0.8)
  }

  func testPlusDeSyllabesDiviseLaNoteLaPlusLongue() {
    let n = [Note(debut: 0, duree: 0.3, hauteur: 60), Note(debut: 0.4, duree: 1.0, hauteur: 62)]
    let r = alignerPhrase(syl(["a", "b", "c", "d"]), n)
    XCTAssertEqual(r.placements.count, 4)
    XCTAssertEqual(r.placements.map(\.debut), [0, 0.4, 0.65, 0.9], accuracy: 1e-9)
    XCTAssertEqual(r.placements.map { $0.notes[0].hauteur }, [60, 62, 62, 62])
    // La durée totale est conservée et rien ne se chevauche.
    XCTAssertEqual(r.placements.last!.fin, 1.4, accuracy: 1e-9)
    for k in 1..<4 { XCTAssertGreaterThanOrEqual(r.placements[k].debut, r.placements[k - 1].fin - 1e-9) }
    XCTAssertTrue(r.avertissements.isEmpty)
  }

  func testMoinsDeSyllabesLieLesNotesEnchainees() {
    // Notes 1 et 2 collées (même souffle, pas de consonne) : un mélisme.
    let n = [Note(debut: 0, duree: 0.3, hauteur: 60), Note(debut: 0.35, duree: 0.3, hauteur: 62),
             Note(debut: 0.65, duree: 0.3, hauteur: 64), Note(debut: 1.05, duree: 0.3, hauteur: 65)]
    let r = alignerPhrase(syl(["gril", "lon", "chante"]), n)
    XCTAssertEqual(r.placements.map { $0.notes.map(\.hauteur) }, [[60], [62, 64], [65]])
  }

  func testLignesSurPhrases() {
    let n = notes([0, 0.4, 2, 2.4, 2.8])
    let p = [syl(["a", "b"]), syl(["c", "d", "e"], phrase: 1)]
    let r = aligner(p, sur: n)
    XCTAssertEqual(r.placements.map(\.syllabe.texte), ["a", "b", "c", "d", "e"])
    XCTAssertEqual(r.placements[2].debut, 2)
    XCTAssertTrue(r.avertissements.isEmpty)
  }

  func testPlusDeLignesQueDePhrases() {
    let r = aligner([syl(["a"]), syl(["b"], phrase: 1)], sur: [Note(debut: 0, duree: 1, hauteur: 60)])
    XCTAssertEqual(r.placements.count, 2)
    XCTAssertFalse(r.avertissements.isEmpty)
  }

  func testJSONAllerRetourEtRetoucheALaMain() throws {
    let m = Melodie(notes: notes([0, 0.4]), duree: 1)
    let r = alignerPhrase([Syllabe(texte: "quet", ipa: "kɛ", phrase: 0, mot: 0), Syllabe(texte: "lon", phrase: 0, mot: 1)], m.notes)
    let f = FichierAlignement(titre: "Dudul", langue: .francais, melodie: m, placements: r.placements)
    let texte = String(data: try f.json(), encoding: .utf8)!
    XCTAssertTrue(texte.contains("\"note\" : \"C4\""))
    let relu = try FichierAlignement.lire(Data(texte.utf8))
    XCTAssertEqual(relu.placements, r.placements)
    // Retouche : la 2e syllabe passe en E4 et commence plus tard.
    var retouche = relu
    retouche.syllabes[1].note = "E4"
    retouche.syllabes[1].debut = 0.5
    XCTAssertEqual(retouche.placements[1].notes, [Note(debut: 0.5, duree: 0.3, hauteur: 64)])
  }
}

final class MIDITests: XCTestCase {
  func testAllerRetourA90BPM() throws {
    let n = [Note(debut: 0, duree: 60.0 / 90, hauteur: 62), Note(debut: 1, duree: 0.5, hauteur: 65), Note(debut: 2.25, duree: 0.2, hauteur: 57)]
    let d = fichierMIDI(n, tempo: 90, titre: "Dudul")
    let relu = try lireMIDI(d)
    XCTAssertEqual(relu.tempo, 90, accuracy: 0.01)
    XCTAssertEqual(relu.notes.map(\.hauteur), [62, 65, 57])
    for (a, b) in zip(relu.notes, n) {
      XCTAssertEqual(a.debut, b.debut, accuracy: 0.002)
      XCTAssertEqual(a.duree, b.duree, accuracy: 0.002)
    }
    XCTAssertEqual([UInt8](d.prefix(4)), Array("MThd".utf8))
  }

  func testLongueurVariable() {
    XCTAssertEqual(longueurVariable(0), [0])
    XCTAssertEqual(longueurVariable(0x7F), [0x7F])
    XCTAssertEqual(longueurVariable(0x80), [0x81, 0x00])
    XCTAssertEqual(longueurVariable(0x3FFF), [0xFF, 0x7F])
  }

  func testMonophonieForcee() throws {
    // La 2e note démarre avant la fin de la 1re : la 1re est coupée.
    let d = fichierMIDI([Note(debut: 0, duree: 1, hauteur: 60), Note(debut: 0.5, duree: 1, hauteur: 64)], tempo: 120)
    let relu = try lireMIDI(d)
    XCTAssertEqual(relu.notes.count, 2)
    XCTAssertEqual(relu.notes[0].duree, 0.5, accuracy: 0.002)
  }
}

func XCTAssertEqual(_ a: [Double], _ b: [Double], accuracy: Double, file: StaticString = #filePath, line: UInt = #line) {
  XCTAssertEqual(a.count, b.count, file: file, line: line)
  for (x, y) in zip(a, b) { XCTAssertEqual(x, y, accuracy: accuracy, file: file, line: line) }
}
