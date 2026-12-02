// torix-chant — le mode chant de Torix en ligne de commande, hors ligne.
//
//   torix-chant voix [--langue fr|ary]
//   torix-chant syllabes --paroles dudul.txt [--langue fr|ary]
//   torix-chant melodie  --ref memo.m4a [--midi m.mid] --titre "…" --sortie dossier
//                        [--tempo 90] [--quantifier 0.5] [--hauteur-libre]
//   torix-chant chanter  --ref memo.m4a [--midi m.mid] --paroles dudul.txt --langue fr|ary
//                        --titre "…" --sortie dossier [--tempo 90] [--quantifier 0.5]
//                        [--alignement retouche.json] [--voix <identifiant>]
//                        [--vibrato 15] [--transition 0.05] [--transposer -12]
//                        [--sans-respiration] [--voix-test]
import ChantCore
import Foundation
#if canImport(AVFoundation)
import AVFoundation
import ChantApple
#endif

struct Erreur: Error, CustomStringConvertible { let description: String }

let args = Array(CommandLine.arguments.dropFirst())
let commande = args.first ?? "aide"
var options: [String: String] = [:]
var drapeaux: Set<String> = []
do {
  var i = 1
  while i < args.count {
    let a = args[i]
    if a.hasPrefix("--") {
      if i + 1 < args.count, !args[i + 1].hasPrefix("--") || Double(args[i + 1]) != nil {
        options[String(a.dropFirst(2))] = args[i + 1]; i += 2
      } else { drapeaux.insert(String(a.dropFirst(2))); i += 1 }
    } else { i += 1 }
  }
}

func option(_ n: String) throws -> String {
  guard let v = options[n] else { throw Erreur(description: "Il manque --\(n).") }
  return v
}
func nombre(_ n: String, _ defaut: Double) throws -> Double {
  guard let v = options[n] else { return defaut }
  guard let d = Double(v.replacingOccurrences(of: ",", with: ".")) else { throw Erreur(description: "--\(n) : nombre attendu, pas « \(v) ».") }
  return d
}
func url(_ chemin: String) -> URL { URL(fileURLWithPath: (chemin as NSString).expandingTildeInPath) }
func langue() throws -> Langue {
  let v = options["langue"] ?? "fr"
  if let l = Langue(rawValue: v) { return l }
  if ["darija", "ar", "arabe"].contains(v.lowercased()) { return .darija }
  throw Erreur(description: "Langue inconnue « \(v) » : fr ou ary (darija).")
}

/// Audio → mono 48 kHz. Sur Mac : tout format ; ailleurs : WAV seulement.
func chargerSon(_ u: URL) throws -> [Float] {
  #if canImport(AVFoundation)
  return try chargerAudio(u)
  #else
  let s = try lireWAV(Data(contentsOf: u))
  return reechantillonner(s.echantillons, de: s.frequence, vers: frequenceRendu)
  #endif
}

func melodie() throws -> Melodie {
  let tempo = try nombre("tempo", 90)
  let ref = options["ref"].map(url)
  var reglages = ReglagesNotes()
  reglages.arrondir = !drapeaux.contains("hauteur-libre")
  var m: Melodie
  if let midi = options["midi"].map(url) {
    let duree = try ref.map { Double(try chargerSon($0).count) / frequenceRendu }
    m = try melodieDepuisMIDI(Data(contentsOf: midi), tempo: tempo, dureeReference: duree)
  } else if let ref {
    m = extraireMelodie(try chargerSon(ref), frequence: frequenceRendu, tempo: tempo, notes: reglages)
  } else { throw Erreur(description: "Il faut --ref (voix de référence) ou --midi.") }
  m.notes = quantifier(m.notes, tempo: tempo, force: try nombre("quantifier", 0))
  return m
}

func afficher(_ m: Melodie) {
  print("Mélodie : \(m.notes.count) notes, \(String(format: "%.3f", m.duree)) s (\(m.echantillons) échantillons à 48 kHz), \(Int(m.tempo)) BPM")
  for (k, g) in phrasesDeNotes(m.notes).enumerated() {
    print("  phrase \(k + 1) : " + g.map { "\(nomDeNote(m.notes[$0].hauteur))@\(String(format: "%.2f", m.notes[$0].debut))" }.joined(separator: " "))
  }
}

func principal() async throws {
  switch commande {
  case "voix":
    #if canImport(AVFoundation)
    let l = try langue()
    let liste = SyntheseApple.voixDisponibles(langue: l.langueVoix)
    if liste.isEmpty { print("Aucune voix \(l.langueVoix) installée. Réglages Système → Accessibilité → Contenu énoncé → Voix du système.") }
    for v in liste { print("\(v.identifier)\t\(v.name)\t\(v.language)\t\(v.quality == .premium ? "premium" : v.quality == .enhanced ? "améliorée" : "standard")") }
    #else
    throw Erreur(description: "Les voix d’Apple n’existent que sur Mac.")
    #endif

  case "syllabes":
    let p = decouperParoles(try String(contentsOf: url(try option("paroles")), encoding: .utf8), langue: try langue())
    for (k, s) in p.enumerated() {
      let morceaux: [String] = s.map { syl in
        guard let ipa = syl.ipa else { return syl.texte }
        return "\(syl.texte)[\(ipa)]"
      }
      print("\(k + 1). \(morceaux.joined(separator: " · "))  (\(s.count))")
    }

  case "hauteur":
    // Courbe de hauteur d'un fichier, trame par trame (pour vérifier à l'œil).
    let x = try chargerSon(url(try option("son")))
    let de = try nombre("de", 0), a = try nombre("a", .infinity)
    for t in suivreHauteur(x, frequence: frequenceRendu) where t.temps >= de && t.temps <= a {
      let h = t.f0.map { "\(nomDeNote(midi($0)))\t\(String(format: "%+.0f", (midi($0) - midi($0).rounded()) * 100))" } ?? "—"
      print(String(format: "%.3f\t%.1f dB\t", t.temps, t.energie) + h)
    }

  case "melodie":
    let m = try melodie()
    afficher(m)
    let titre = try option("titre")
    let dossier = url(try option("sortie"))
    try FileManager.default.createDirectory(at: dossier, withIntermediateDirectories: true)
    let u = dossier.appendingPathComponent(NomsExport.melodie(titre, tempo: m.tempo))
    try fichierMIDI(m.notes, tempo: m.tempo, titre: titre).write(to: u)
    print("→ \(u.path)")

  case "chanter":
    let l = try langue()
    let titre = try option("titre")
    let dossier = url(try option("sortie"))
    var reglages = ReglagesChant()
    reglages.vibratoCents = try nombre("vibrato", reglages.vibratoCents)
    reglages.transition = try nombre("transition", reglages.transition)
    reglages.transposition = try nombre("transposer", 0)
    reglages.respirations = !drapeaux.contains("sans-respiration")
    var m = try melodie()
    let placements: [Placement]
    var avert: [String] = []
    if let a = options["alignement"] {
      let f = try FichierAlignement.lire(Data(contentsOf: url(a)))
      placements = f.placements
      m.notes = placements.flatMap(\.notes) // la retouche fait foi, MIDI compris
      print("Alignement relu : \(placements.count) syllabes.")
    } else {
      let p = decouperParoles(try String(contentsOf: url(try option("paroles")), encoding: .utf8), langue: l)
      let r = aligner(p, sur: m.notes)
      placements = r.placements
      avert = r.avertissements
    }
    afficher(m)
    let resultat: ResultatChant
    if drapeaux.contains("voix-test") {
      resultat = chanter(placements, melodie: m, reglages: reglages, avertissements: avert) { VoixDeTest().dire($0) }
    } else {
      #if canImport(AVFoundation)
      let voix: AVSpeechSynthesisVoice? = options["voix"].map { AVSpeechSynthesisVoice(identifier: $0) } ?? SyntheseApple.voixParDefaut(pour: l)
      guard let voix else { throw Erreur(description: "Aucune voix \(l.langueVoix) installée (torix-chant voix --langue \(l.rawValue)).") }
      print("Voix : \(voix.name) (\(voix.language))")
      resultat = try await chanterAvecApple(placements, melodie: m, synthese: SyntheseApple(voix: voix), reglages: reglages,
                                            avertissements: avert) { i, n in
        if i % 10 == 0 || i == n { print("  syllabes dites : \(i)/\(n)") }
      }
      #else
      throw Erreur(description: "Sans Mac, seule la voix de test existe : ajoute --voix-test.")
      #endif
    }
    for a in resultat.avertissements { print("⚠︎ \(a)") }
    print(resultat.rapport.resume)
    if resultat.rendu.gain < 1 { print("Gain réduit de \(String(format: "%.1f", -decibels(Double(resultat.rendu.gain)))) dB pour ne pas écrêter.") }
    for u in try exporter(resultat.rendu, melodie: m, titre: titre, langue: l, dossier: dossier) { print("→ \(u.path)") }

  default:
    print("""
      torix-chant — le mode chant de Torix, hors ligne.
        voix      [--langue fr|ary]                      voix d’Apple installées
        syllabes  --paroles f.txt [--langue fr|ary]      vérifier le découpage
        hauteur   --son f.wav [--de 0.8 --a 1.2]         courbe de hauteur, trame par trame
        melodie   --ref memo.m4a | --midi m.mid --titre T --sortie D [--quantifier 0.5]
        chanter   --ref memo.m4a [--midi m.mid] --paroles f.txt --langue fr|ary --titre T --sortie D
                  [--alignement a.json] [--voix id] [--vibrato 15] [--transposer N] [--sans-respiration]
      Notice : torix/chant/README.md
      """)
  }
}

Task {
  do {
    try await principal()
    exit(0)
  } catch {
    FileHandle.standardError.write(Data("Erreur : \(error)\n".utf8))
    exit(1)
  }
}
RunLoop.main.run()
