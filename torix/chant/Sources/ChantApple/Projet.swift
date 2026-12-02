// Ce que l'app et l'outil font avec Apple : voix de référence ou MIDI →
// mélodie ; mélodie + paroles → chant.
#if canImport(AVFoundation)
import AVFoundation
import ChantCore

/// Voix de référence (et/ou MIDI) → mélodie. Le MIDI, s'il est donné,
/// remplace la mélodie chantée ; la durée reste celle de la référence.
public func chargerMelodie(reference: URL?, midi: URL?, tempo: Double = 90, quantification: Double = 0,
                           notes: ReglagesNotes = ReglagesNotes()) throws -> Melodie {
  var m: Melodie
  if let midi {
    let duree = try reference.map { Double(try chargerAudio($0).count) / frequenceRendu }
    m = try melodieDepuisMIDI(Data(contentsOf: midi), tempo: tempo, dureeReference: duree)
  } else if let reference {
    m = extraireMelodie(try chargerAudio(reference), frequence: frequenceRendu, tempo: tempo, notes: notes)
  } else {
    throw ErreurAudio.illisible("ni voix de référence ni MIDI")
  }
  m.notes = quantifier(m.notes, tempo: tempo, force: quantification)
  return m
}

/// Placements → chant, avec la voix d'Apple.
public func chanterAvecApple(_ placements: [Placement], melodie: Melodie, synthese: SyntheseApple,
                             reglages: ReglagesChant, avertissements: [String] = [],
                             progression: ((Int, Int) -> Void)? = nil) async throws -> ResultatChant {
  var audios: [String: [Float]] = [:]
  var avert = avertissements
  for (i, p) in placements.enumerated() {
    progression?(i, placements.count)
    let cle = p.syllabe.texte + "|" + (p.syllabe.ipa ?? "")
    if audios[cle] != nil { continue }
    do { audios[cle] = try await synthese.dire(p.syllabe) } catch {
      audios[cle] = []
      avert.append("« \(p.syllabe.texte) » : \(error)")
    }
  }
  progression?(placements.count, placements.count)
  return chanter(placements, melodie: melodie, reglages: reglages, avertissements: avert) {
    audios[$0.texte + "|" + ($0.ipa ?? "")] ?? []
  }
}
#endif
