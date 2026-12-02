// L'état de l'écran et les actions : importer, extraire, chanter, écouter,
// exporter. Les calculs lourds tournent hors du fil principal.
#if os(macOS)
import AppKit
import AVFoundation
import ChantApple
import ChantCore
import SwiftUI
import UniformTypeIdentifiers

enum Mode: String, CaseIterable, Identifiable {
  case lire = "Lire", chanter = "Chanter"
  var id: String { rawValue }
}

@MainActor
final class Atelier: ObservableObject {
  @Published var mode: Mode = .chanter
  @Published var titre = "L’hymne du grillon"
  @Published var langue: Langue = .francais { didSet { choisirVoix(); oublierChant() } }
  @Published var voixID = "" { didSet { oublierChant() } }
  @Published var paroles = "" { didSet { if alignementManuel == nil { oublierChant() } } }
  @Published var texteLecture = ""
  @Published var source: URL?
  @Published var reference: URL?
  @Published var melodie: Melodie?
  @Published var quantification = 0.0 { didSet { requantifier() } }
  @Published var vibrato = 15.0 { didSet { oublierChant() } }
  @Published var alignementManuel: [Placement]?
  @Published var resultat: ResultatChant?
  @Published var occupe: String?
  @Published var message = ""
  @Published var enEcoute = false

  private var notesBrutes: [Note] = []
  private let lecteur = Lecteur()
  let tempo = 90.0

  init() { choisirVoix() }

  var voix: [AVSpeechSynthesisVoice] { SyntheseApple.voixDisponibles(langue: langue.langueVoix) }

  private func choisirVoix() {
    if !voix.contains(where: { $0.identifier == voixID }) { voixID = voix.first?.identifier ?? "" }
  }

  private func synthese() throws -> SyntheseApple {
    guard let v = AVSpeechSynthesisVoice(identifier: voixID) else {
      throw ErreurAudio.synthese("aucune voix \(langue.langueVoix) installée. Réglages Système → Accessibilité → Contenu énoncé.")
    }
    return SyntheseApple(voix: v)
  }

  func oublierChant() { resultat = nil }

  // MARK: Mélodie

  func importerSource() {
    let p = NSOpenPanel()
    p.allowedContentTypes = [.audio, .mpeg4Audio, .midi, UTType(filenameExtension: "mid") ?? .midi]
    p.message = "Voix de référence (dictaphone : M4A) ou mélodie MIDI"
    guard p.runModal() == .OK, let u = p.url else { return }
    let estMIDI = ["mid", "midi"].contains(u.pathExtension.lowercased())
    if estMIDI { source = u } else { source = u; reference = u }
    alignementManuel = nil
    extraire(midi: estMIDI ? u : nil)
  }

  private func extraire(midi: URL?) {
    let ref = reference
    occupe = midi == nil ? "Extraction de la mélodie…" : "Lecture du MIDI…"
    Task {
      do {
        let m = try await Task.detached { try chargerMelodie(reference: ref, midi: midi, tempo: 90) }.value
        notesBrutes = m.notes
        melodie = m
        requantifier()
        message = "\(m.notes.count) notes, \(phrasesDeNotes(m.notes).count) phrases, \(String(format: "%.2f", m.duree)) s."
      } catch { message = "Erreur : \(error)" }
      occupe = nil
    }
  }

  private func requantifier() {
    guard melodie != nil, !notesBrutes.isEmpty else { return }
    melodie?.notes = quantifier(notesBrutes, tempo: tempo, force: quantification)
    oublierChant()
  }

  /// Retouche d'une note à la main (les notes brutes suivent : la
  /// quantification repart de la retouche).
  func modifierNote(_ i: Int, _ f: (inout Note) -> Void) {
    guard var m = melodie, m.notes.indices.contains(i) else { return }
    f(&m.notes[i])
    m.notes[i].duree = max(0.03, m.notes[i].duree)
    melodie = m
    notesBrutes = m.notes
    alignementManuel = nil
    oublierChant()
  }

  func scinder(_ i: Int) {
    guard var m = melodie, m.notes.indices.contains(i) else { return }
    let n = m.notes[i]
    m.notes[i].duree = n.duree / 2
    m.notes.insert(Note(debut: n.debut + n.duree / 2, duree: n.duree / 2, hauteur: n.hauteur), at: i + 1)
    melodie = m; notesBrutes = m.notes; alignementManuel = nil; oublierChant()
  }

  func supprimer(_ i: Int) {
    guard var m = melodie, m.notes.indices.contains(i) else { return }
    m.notes.remove(at: i)
    melodie = m; notesBrutes = m.notes; alignementManuel = nil; oublierChant()
  }

  func importerAlignement() {
    let p = NSOpenPanel()
    p.allowedContentTypes = [.json]
    guard p.runModal() == .OK, let u = p.url else { return }
    do {
      let f = try FichierAlignement.lire(Data(contentsOf: u))
      alignementManuel = f.placements
      if var m = melodie { m.notes = f.placements.flatMap(\.notes); melodie = m } else {
        melodie = Melodie(notes: f.placements.flatMap(\.notes), duree: f.dureeReference, echantillons: f.echantillonsReference, tempo: f.tempo)
      }
      oublierChant()
      message = "Alignement relu : \(f.syllabes.count) syllabes (il remplace le découpage automatique des paroles)."
    } catch { message = "Alignement illisible : \(error)" }
  }

  // MARK: Chant

  private func chanter() async throws -> ResultatChant {
    if let r = resultat { return r }
    guard let m = melodie else { throw ErreurAudio.illisible("importe d’abord la voix de référence (ou un MIDI)") }
    var avert: [String] = []
    let placements: [Placement]
    if let a = alignementManuel { placements = a } else {
      let p = decouperParoles(paroles, langue: langue)
      guard !p.isEmpty else { throw ErreurAudio.synthese("colle d’abord les paroles, une phrase par ligne") }
      let a = aligner(p, sur: m.notes)
      placements = a.placements
      avert = a.avertissements
    }
    var reglages = ReglagesChant()
    reglages.vibratoCents = vibrato
    let s = try synthese()
    occupe = "Torix chante…"
    let r = try await chanterAvecApple(placements, melodie: m, synthese: s, reglages: reglages, avertissements: avert) { [weak self] i, n in
      Task { @MainActor in self?.occupe = "Torix chante… \(i)/\(n) syllabes" }
    }
    resultat = r
    message = ([r.rapport.resume] + r.avertissements.map { "⚠︎ " + $0 }).joined(separator: "\n")
    return r
  }

  func ecouter() {
    Task {
      do {
        let son: [Float]
        if mode == .lire {
          occupe = "Torix lit…"
          son = try await synthese().lire(texteLecture)
        } else {
          son = try await chanter().rendu.complet
        }
        occupe = nil
        enEcoute = true
        try lecteur.jouer(son) { Task { @MainActor in self.enEcoute = false } }
      } catch { occupe = nil; message = "Erreur : \(error)" }
    }
  }

  func arreter() { lecteur.arreter(); enEcoute = false }

  func exporter() {
    Task {
      do {
        if mode == .lire {
          let p = NSSavePanel()
          p.nameFieldStringValue = NomsExport.lecture(titre)
          p.allowedContentTypes = [.wav]
          guard p.runModal() == .OK, let u = p.url else { return }
          occupe = "Torix lit…"
          try wav24(try await synthese().lire(texteLecture)).write(to: u)
          message = "→ \(u.path)"
        } else {
          let p = NSOpenPanel()
          p.canChooseDirectories = true
          p.canChooseFiles = false
          p.canCreateDirectories = true
          p.prompt = "Exporter ici"
          guard p.runModal() == .OK, let dossier = p.url else { return }
          let r = try await chanter()
          guard let m = melodie else { return }
          let urls = try ChantCore.exporter(r.rendu, melodie: m, titre: titre, langue: langue, dossier: dossier)
          message = r.rapport.resume + "\n" + urls.map { "→ " + $0.lastPathComponent }.joined(separator: "\n")
          NSWorkspace.shared.activateFileViewerSelecting(urls)
        }
      } catch { message = "Erreur : \(error)" }
      occupe = nil
    }
  }
}
#endif
