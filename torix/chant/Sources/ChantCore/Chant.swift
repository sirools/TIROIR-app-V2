// Les étapes du mode chant, dans l'ordre, pour l'app et l'outil en ligne
// de commande. La synthèse des syllabes est fournie de l'extérieur (Apple,
// ou la voix de test).
import Foundation

/// Mélodie lue dans un MIDI. Avec une voix de référence, l'export prend sa
/// durée exacte ; sans, la durée va jusqu'à la dernière note plus une seconde.
public func melodieDepuisMIDI(_ data: Data, tempo: Double? = nil, dureeReference: Double? = nil) throws -> Melodie {
  let m = try lireMIDI(data)
  let duree = dureeReference ?? ((m.notes.last?.fin ?? 0) + 1)
  return Melodie(notes: m.notes, duree: duree, tempo: tempo ?? m.tempo)
}

public struct ResultatChant {
  public var rendu: RenduChant
  public var rapport: RapportJustesse
  public var avertissements: [String]
}

/// Placements → chant rendu et mesuré.
public func chanter(_ placements: [Placement], melodie: Melodie, reglages: ReglagesChant,
                    avertissements: [String] = [], dire: (Syllabe) throws -> [Float]) rethrows -> ResultatChant {
  let audios = try placements.map { try dire($0.syllabe) }
  let rendu = rendreChant(placements, audios: audios, echantillons: melodie.echantillons, reglages: reglages)
  var avert = avertissements
  for (p, a) in zip(placements, audios) where a.isEmpty { avert.append("« \(p.syllabe.texte) » : la voix n’a rien dit.") }
  return ResultatChant(rendu: rendu, rapport: verifierJustesse(rendu, transposition: reglages.transposition), avertissements: avert)
}
