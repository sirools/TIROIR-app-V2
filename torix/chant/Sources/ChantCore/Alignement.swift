// Répartition des syllabes sur les notes.
//
// 1. Les lignes des paroles sont appariées aux phrases musicales (groupes de
//    notes séparés par un silence), en recollant ou recoupant au besoin.
// 2. Dans chaque phrase :
//    - autant de syllabes que de notes : une chacune ;
//    - plus de syllabes : on divise en deux la note la plus longue, encore
//      et encore ;
//    - moins de syllabes : une syllabe tient plusieurs notes (mélisme). On
//      lie les notes enchaînées sans trou de voix (dans la référence, une
//      nouvelle syllabe commence presque toujours par une consonne, donc un
//      petit trou ; une même syllabe, non).
// Le résultat s'exporte en JSON (FichierAlignement), se retouche à la main
// et se relit.
import Foundation

public struct Placement: Codable, Equatable {
  public var syllabe: Syllabe
  /// Une ou plusieurs notes (mélisme), dans l'ordre, sans chevauchement.
  public var notes: [Note]
  public var debut: Double { notes.first?.debut ?? 0 }
  public var fin: Double { notes.last?.fin ?? 0 }
  public init(syllabe: Syllabe, notes: [Note]) { self.syllabe = syllabe; self.notes = notes }
}

public struct ResultatAlignement {
  public var placements: [Placement]
  public var avertissements: [String]
}

/// Durée sous laquelle diviser une note devient douteux.
let dureeMinDivision = 0.12

public func aligner(_ phrases: [[Syllabe]], sur notes: [Note], silencePhrase: Double = 0.35) -> ResultatAlignement {
  var avert: [String] = []
  guard !notes.isEmpty else { return ResultatAlignement(placements: [], avertissements: ["Aucune note : rien à chanter."]) }
  var lignes = phrases.filter { !$0.isEmpty }
  guard !lignes.isEmpty else { return ResultatAlignement(placements: [], avertissements: ["Aucune parole."]) }
  let groupes = ajusterPhrases(phrasesDeNotes(notes, silence: silencePhrase), notes: notes, nombre: lignes.count)
  if groupes.count < lignes.count {
    avert.append("Plus de lignes de paroles (\(lignes.count)) que de phrases chantées (\(groupes.count)) : les dernières lignes sont chantées à la suite.")
    let surplus = lignes[groupes.count...].flatMap { $0 }
    lignes = Array(lignes[..<groupes.count])
    lignes[lignes.count - 1] += surplus
  }
  var placements: [Placement] = []
  for (k, g) in groupes.enumerated() {
    let r = alignerPhrase(lignes[k], g.map { notes[$0] })
    placements += r.placements
    avert += r.avertissements.map { "Phrase \(k + 1) : \($0)" }
  }
  return ResultatAlignement(placements: placements, avertissements: avert)
}

/// Une phrase : syllabes et notes déjà appariées.
public func alignerPhrase(_ syllabes: [Syllabe], _ notesPhrase: [Note]) -> ResultatAlignement {
  var notes = notesPhrase
  var avert: [String] = []
  let s = syllabes.count
  guard s > 0, !notes.isEmpty else { return ResultatAlignement(placements: [], avertissements: []) }
  if s > notes.count {
    var courte = false
    while notes.count < s {
      let i = notes.indices.max { notes[$0].duree < notes[$1].duree }!
      let n = notes[i]
      if n.duree < 2 * dureeMinDivision { courte = true }
      let moitie = n.duree / 2
      notes[i] = Note(debut: n.debut, duree: moitie, hauteur: n.hauteur)
      notes.insert(Note(debut: n.debut + moitie, duree: moitie, hauteur: n.hauteur), at: i + 1)
    }
    if courte { avert.append("beaucoup plus de syllabes que de notes : certaines syllabes sont très courtes.") }
    return ResultatAlignement(placements: zip(syllabes, notes).map { Placement(syllabe: $0, notes: [$1]) }, avertissements: avert)
  }
  // Moins de syllabes : lier les enchaînements les plus serrés.
  let aLier = notes.count - s
  let liaisons = Set((0..<(notes.count - 1)).sorted { a, b in
    let ea = notes[a + 1].debut - notes[a].fin, eb = notes[b + 1].debut - notes[b].fin
    if abs(ea - eb) > 1e-6 { return ea < eb }
    return a > b // à égalité : plutôt vers la fin de la phrase (tenue finale)
  }.prefix(aLier))
  var placements: [Placement] = []
  var courant: [Note] = []
  var k = 0
  for (i, n) in notes.enumerated() {
    courant.append(n)
    if !liaisons.contains(i) {
      placements.append(Placement(syllabe: syllabes[k], notes: courant))
      courant = []
      k += 1
    }
  }
  return ResultatAlignement(placements: placements, avertissements: avert)
}

// MARK: - Fichier d'alignement (JSON, retouchable)

public struct FichierAlignement: Codable, Equatable {
  public struct Entree: Codable, Equatable {
    public var phrase: Int
    public var mot: Int
    public var syllabe: String
    public var ipa: String?
    /// Secondes depuis le début de la référence.
    public var debut: Double
    public var duree: Double
    /// Première note, en clair (« D4 »).
    public var note: String
    /// Détail des notes tenues par la syllabe (mélisme : plusieurs).
    public var notes: [Note]
  }
  public var version = 1
  public var titre: String
  public var langue: String
  public var tempo: Double
  public var dureeReference: Double
  public var echantillonsReference: Int
  public var syllabes: [Entree]

  public init(titre: String, langue: Langue, melodie: Melodie, placements: [Placement]) {
    self.titre = titre
    self.langue = langue.rawValue
    tempo = melodie.tempo
    dureeReference = melodie.duree
    echantillonsReference = melodie.echantillons
    syllabes = placements.map { p in
      let arrondi = { (v: Double) in (v * 10_000).rounded() / 10_000 }
      return Entree(phrase: p.syllabe.phrase + 1, mot: p.syllabe.mot + 1, syllabe: p.syllabe.texte, ipa: p.syllabe.ipa,
                    debut: arrondi(p.debut), duree: arrondi(p.fin - p.debut),
                    note: nomDeNote(p.notes.first?.hauteur ?? 60),
                    notes: p.notes.map { Note(debut: arrondi($0.debut), duree: arrondi($0.duree), hauteur: $0.hauteur) })
    }
  }

  /// Placements relus. Si on a retouché `debut`, `duree` ou `note` d'une
  /// syllabe à une seule note sans toucher `notes`, la retouche l'emporte.
  public var placements: [Placement] {
    syllabes.map { e in
      var notes = e.notes
      if notes.count <= 1 {
        let h = noteDepuisNom(e.note) ?? notes.first?.hauteur ?? 60
        notes = [Note(debut: e.debut, duree: e.duree, hauteur: notes.first.map { abs($0.hauteur.rounded() - h) < 0.5 ? $0.hauteur : h } ?? h)]
      }
      return Placement(syllabe: Syllabe(texte: e.syllabe, ipa: e.ipa, phrase: e.phrase - 1, mot: e.mot - 1), notes: notes)
    }
  }

  public func json() throws -> Data {
    let e = JSONEncoder()
    e.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
    return try e.encode(self)
  }

  public static func lire(_ d: Data) throws -> FichierAlignement { try JSONDecoder().decode(FichierAlignement.self, from: d) }
}
