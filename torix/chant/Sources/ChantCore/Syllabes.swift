// Paroles → syllabes, par langue.
//
// Format des paroles : une phrase par ligne (lignes vides et lignes
// commençant par « # » ignorées). Les mots sont découpés automatiquement ;
// un tiret impose le découpage (« cri-quet »), et « syllabe=API » impose la
// prononciation d'une syllabe en alphabet phonétique (« quet=kɛ »).
//
// Pour ajouter une langue (l'espéranto ensuite) : une valeur de `Langue` et
// un `Syllabeur`, rien d'autre ne change.
import Foundation

public enum Langue: String, Codable, CaseIterable {
  case francais = "fr"
  /// Darija marocaine, saisie en arabizi (« 3 » = ع, « 7 » = ح…), lue en API.
  case darija = "ary"

  public var nom: String {
    switch self {
    case .francais: return "Français"
    case .darija: return "Darija (arabizi)"
    }
  }
  /// Langue de la voix de synthèse à utiliser (BCP 47).
  public var langueVoix: String {
    switch self {
    case .francais: return "fr-FR"
    case .darija: return "ar-001"
    }
  }
  var syllabeur: Syllabeur {
    switch self {
    case .francais: return SyllabeurFrancais()
    case .darija: return SyllabeurArabizi()
    }
  }
}

public struct Syllabe: Codable, Equatable, Hashable {
  /// Ce qu'on lit : un morceau du mot tel qu'écrit.
  public var texte: String
  /// Prononciation imposée en API (arabizi, ou « =… » à la main).
  public var ipa: String?
  public var phrase: Int
  public var mot: Int
  public init(texte: String, ipa: String? = nil, phrase: Int, mot: Int) {
    self.texte = texte; self.ipa = ipa; self.phrase = phrase; self.mot = mot
  }
}

struct SyllabeBrute: Equatable {
  var texte: String
  var ipa: String?
  var sansVoyelle = false
}

protocol Syllabeur {
  /// Découpage automatique d'un mot (sans tiret).
  func syllabes(_ mot: String) -> [SyllabeBrute]
  /// Une syllabe écrite à la main (entre tirets).
  func syllabeImposee(_ texte: String) -> SyllabeBrute
}

private let ponctuation = CharacterSet(charactersIn: ",.;:!?«»\"“”()…—–")

/// Découpe des paroles en phrases de syllabes.
public func decouperParoles(_ paroles: String, langue: Langue) -> [[Syllabe]] {
  let s = langue.syllabeur
  var phrases: [[Syllabe]] = []
  for ligne in paroles.replacingOccurrences(of: "\r", with: "").split(separator: "\n", omittingEmptySubsequences: false) {
    let l = ligne.trimmingCharacters(in: .whitespaces)
    if l.isEmpty || l.hasPrefix("#") { continue }
    let p = phrases.count
    var syllabes: [Syllabe] = []
    var enAttente: [SyllabeBrute] = [] // mots sans voyelle, collés au suivant
    var nMot = 0
    for brut in l.split(whereSeparator: { $0 == " " || $0 == "\t" }) {
      let mot = String(brut).trimmingCharacters(in: ponctuation)
      if mot.isEmpty { continue }
      var morceaux: [SyllabeBrute]
      if mot.contains("-") || mot.contains("=") {
        morceaux = mot.split(separator: "-").map { piece -> SyllabeBrute in
          let parts = piece.split(separator: "=", maxSplits: 1).map(String.init)
          if parts.count == 2 { return SyllabeBrute(texte: parts[0], ipa: parts[1]) }
          return s.syllabeImposee(parts.first ?? "")
        }.filter { !$0.texte.isEmpty }
        // Un morceau sans voyelle (l'article « l- » en darija) ne se chante
        // pas seul : il se colle au morceau suivant (ou au précédent).
        var k = 0
        while morceaux.count > 1, k < morceaux.count {
          if morceaux[k].sansVoyelle {
            let m = morceaux.remove(at: k)
            if k < morceaux.count { morceaux[k] = collerMot([m, morceaux[k]]) } else { morceaux[k - 1] = collerMot([morceaux[k - 1], m]) }
          } else { k += 1 }
        }
      } else {
        morceaux = s.syllabes(mot)
      }
      if morceaux.count == 1, morceaux[0].sansVoyelle {
        enAttente.append(morceaux[0])
        continue
      }
      if !enAttente.isEmpty, !morceaux.isEmpty {
        let avant = enAttente
        enAttente = []
        morceaux[0] = coller(avant + [morceaux[0]])
      }
      for m in morceaux { syllabes.append(Syllabe(texte: m.texte, ipa: m.ipa, phrase: p, mot: nMot)) }
      nMot += 1
    }
    if !enAttente.isEmpty {
      if let dernier = syllabes.popLast() {
        let c = coller([SyllabeBrute(texte: dernier.texte, ipa: dernier.ipa)] + enAttente)
        syllabes.append(Syllabe(texte: c.texte, ipa: c.ipa, phrase: p, mot: dernier.mot))
      } else {
        let c = coller(enAttente)
        syllabes.append(Syllabe(texte: c.texte, ipa: c.ipa, phrase: p, mot: 0))
      }
    }
    if !syllabes.isEmpty { phrases.append(syllabes) }
  }
  return phrases
}

/// Morceaux d'un même mot : recollés sans espace.
private func collerMot(_ m: [SyllabeBrute]) -> SyllabeBrute {
  let ipa = m.contains { $0.ipa != nil } ? m.map { $0.ipa ?? $0.texte }.joined() : nil
  return SyllabeBrute(texte: m.map(\.texte).joined(), ipa: ipa)
}

/// Mots entiers : recollés avec une espace dans le texte affiché.
private func coller(_ m: [SyllabeBrute]) -> SyllabeBrute {
  let ipa = m.contains { $0.ipa != nil } ? m.map { $0.ipa ?? $0.texte }.joined() : nil
  return SyllabeBrute(texte: m.map(\.texte).joined(separator: " "), ipa: ipa)
}

// MARK: - Français (orthographe)

struct SyllabeurFrancais: Syllabeur {
  /// Faux (par défaut) : le e muet final ne fait pas de syllabe, comme à
  /// l'oral (« crique » = 1). Le forcer à la main : « cri-que ».
  var eMuetChante = false

  static let voyelles = Set("aeiouyàâäéèêëîïôöùûüÿœæ")
  static let liquides = Set("lr")
  static let attaquesFortes = Set("bcdfgkptv")
  static let digrammes = ["ch", "ph", "th", "gn", "qu", "gu", "rh"]

  func syllabeImposee(_ texte: String) -> SyllabeBrute { SyllabeBrute(texte: texte) }

  func syllabes(_ mot: String) -> [SyllabeBrute] {
    let c = Array(mot)
    let b = Array(mot.lowercased())
    guard b.count == c.count else { return [SyllabeBrute(texte: mot)] }
    // Lettre voyelle ? (« u » de « qu », « gu » devant e/i : consonne.)
    func estVoyelle(_ i: Int) -> Bool {
      guard Self.voyelles.contains(b[i]) else { return false }
      if b[i] == "u", i > 0, b[i - 1] == "q" { return false }
      if b[i] == "u", i > 0, b[i - 1] == "g", i + 1 < b.count, "eéèêiy".contains(b[i + 1]) { return false }
      return true
    }
    // Noyaux : suites de voyelles.
    var noyaux: [Range<Int>] = []
    var i = 0
    while i < b.count {
      if estVoyelle(i) {
        var j = i
        while j < b.count, estVoyelle(j) { j += 1 }
        noyaux.append(i..<j)
        i = j
      } else { i += 1 }
    }
    guard noyaux.count > 1 else { return [SyllabeBrute(texte: mot, sansVoyelle: noyaux.isEmpty)] }
    // Coupures entre noyaux.
    var coupures: [Int] = []
    for k in 0..<(noyaux.count - 1) {
      let a = noyaux[k].upperBound, z = noyaux[k + 1].lowerBound
      // Unités consonantiques (digrammes insécables).
      var unites: [Range<Int>] = []
      var p = a
      while p < z {
        if p + 1 < z, Self.digrammes.contains(String(b[p...p + 1])) { unites.append(p..<p + 2); p += 2 } else { unites.append(p..<p + 1); p += 1 }
      }
      func attaque(_ u1: Range<Int>, _ u2: Range<Int>) -> Bool {
        u2.count == 1 && Self.liquides.contains(b[u2.lowerBound]) &&
          (Self.attaquesFortes.contains(b[u1.upperBound - 1]) || u1.count == 2) && u1.count + u2.count <= 3
      }
      switch unites.count {
      case 0: coupures.append(a) // hiatus de lettres non fusionnées (rare)
      case 1: coupures.append(a)
      case 2: coupures.append(attaque(unites[0], unites[1]) ? a : unites[1].lowerBound)
      default:
        let n = unites.count
        coupures.append(attaque(unites[n - 2], unites[n - 1]) ? unites[n - 2].lowerBound : unites[n - 1].lowerBound)
      }
    }
    var morceaux: [SyllabeBrute] = []
    var debut = 0
    for cp in coupures { morceaux.append(SyllabeBrute(texte: String(c[debut..<cp]))); debut = cp }
    morceaux.append(SyllabeBrute(texte: String(c[debut...])))
    // E muet final (« -e », « -es ») : rendu à la syllabe d'avant.
    if !eMuetChante, morceaux.count > 1, let dernier = noyaux.last, String(b[dernier]) == "e" {
      let suite = String(b[dernier.upperBound...])
      if suite.isEmpty || suite == "s" {
        let fin = morceaux.removeLast()
        morceaux[morceaux.count - 1].texte += fin.texte
      }
    }
    return morceaux
  }
}

// MARK: - Darija en arabizi → API

struct SyllabeurArabizi: Syllabeur {
  struct Son { var ecrit: String; var ipa: String; var voyelle: Bool }

  /// Règles, les plus longues d'abord. Majuscules T D S Z H : emphatiques / ħ.
  static let regles: [(String, String, Bool)] = [
    ("kh", "x", false), ("gh", "ɣ", false), ("ch", "ʃ", false), ("sh", "ʃ", false), ("dj", "dʒ", false),
    ("ou", "u", true), ("aa", "aː", true), ("ii", "iː", true), ("uu", "uː", true), ("oo", "oː", true),
    ("2", "ʔ", false), ("3", "ʕ", false), ("5", "x", false), ("7", "ħ", false), ("9", "q", false), ("6", "tˤ", false),
    ("T", "tˤ", false), ("D", "dˤ", false), ("S", "sˤ", false), ("Z", "zˤ", false), ("H", "ħ", false),
    ("a", "a", true), ("e", "ə", true), ("i", "i", true), ("o", "o", true), ("u", "u", true),
    ("é", "e", true), ("è", "ɛ", true), ("â", "aː", true), ("î", "iː", true), ("û", "uː", true),
    ("b", "b", false), ("c", "k", false), ("d", "d", false), ("f", "f", false), ("g", "ɡ", false), ("h", "h", false),
    ("j", "ʒ", false), ("k", "k", false), ("l", "l", false), ("m", "m", false), ("n", "n", false), ("p", "p", false),
    ("q", "q", false), ("r", "r", false), ("s", "s", false), ("t", "t", false), ("v", "v", false), ("w", "w", false),
    ("x", "x", false), ("y", "j", false), ("z", "z", false),
  ]

  static func sons(_ mot: String) -> [Son] {
    var out: [Son] = []
    var reste = Substring(mot)
    while let premier = reste.first {
      if premier == "'" || premier == "’" { reste = reste.dropFirst(); continue }
      var trouve = false
      for (e, ipa, v) in regles {
        // Majuscules : règle exacte d'abord, puis la même en minuscule.
        if reste.hasPrefix(e) || (e.lowercased() == e && reste.lowercased().hasPrefix(e) && !"TDSZH".contains(premier)) {
          out.append(Son(ecrit: String(reste.prefix(e.count)), ipa: ipa, voyelle: v))
          reste = reste.dropFirst(e.count)
          trouve = true
          break
        }
      }
      if !trouve { out.append(Son(ecrit: String(premier), ipa: "", voyelle: false)); reste = reste.dropFirst() }
    }
    return out
  }

  func syllabeImposee(_ texte: String) -> SyllabeBrute {
    let s = Self.sons(texte)
    return SyllabeBrute(texte: texte, ipa: s.map(\.ipa).joined(), sansVoyelle: !s.contains { $0.voyelle })
  }

  func syllabes(_ mot: String) -> [SyllabeBrute] {
    let s = Self.sons(mot)
    let noyaux = s.indices.filter { s[$0].voyelle }
    guard noyaux.count > 1 else { return [syllabeImposee(mot)] }
    // Entre deux voyelles : la dernière consonne ouvre la syllabe suivante,
    // les autres ferment la précédente (CV, CVC, CVCC).
    var coupures: [Int] = []
    for k in 0..<(noyaux.count - 1) {
      let a = noyaux[k] + 1, z = noyaux[k + 1]
      coupures.append(z - a == 0 ? z : z - 1)
    }
    var out: [SyllabeBrute] = []
    var debut = 0
    for c in coupures + [s.count] {
      let morceau = s[debut..<c]
      out.append(SyllabeBrute(texte: morceau.map(\.ecrit).joined(), ipa: morceau.map(\.ipa).joined()))
      debut = c
    }
    return out
  }
}
