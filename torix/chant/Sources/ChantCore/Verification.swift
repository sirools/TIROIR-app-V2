// Mesure de justesse du chant rendu : pour chaque note, hauteur moyenne
// mesurée sur la partie tenue de la voyelle (sans l'attaque, la transition
// ni la fin), comparée à la note extraite. Critère : moins de 20 cents.
import Foundation

public struct MesureNote: Equatable {
  public var phrase: Int
  public var syllabe: String
  public var debut: Double
  public var cible: Double
  public var mesure: Double?
  public var ecart: Double? { mesure.map { cents($0, cible) } }
}

public struct RapportJustesse {
  public static let tolerance = 20.0
  public var notes: [MesureNote]
  public var mesurees: [MesureNote] { notes.filter { $0.mesure != nil } }
  public var ecartMax: Double { mesurees.compactMap { $0.ecart.map(abs) }.max() ?? 0 }
  public var horsTolerance: [MesureNote] { mesurees.filter { abs($0.ecart!) >= Self.tolerance } }

  public var resume: String {
    let m = mesurees.count
    var s = "Justesse : \(m)/\(notes.count) notes mesurées, écart max \(String(format: "%.1f", ecartMax)) cents"
    if horsTolerance.isEmpty { s += " — toutes sous \(Int(Self.tolerance)) cents." } else {
      s += " — \(horsTolerance.count) au-delà de \(Int(Self.tolerance)) cents :"
      for n in horsTolerance {
        s += "\n  phrase \(n.phrase + 1), « \(n.syllabe) » à \(String(format: "%.2f", n.debut)) s : \(String(format: "%+.0f", n.ecart!)) cents"
      }
    }
    return s
  }
}

public func verifierJustesse(_ rendu: RenduChant, transposition: Double = 0) -> RapportJustesse {
  let trames = suivreHauteur(rendu.complet, frequence: frequenceRendu)
  let pas = trames.count > 1 ? trames[1].temps - trames[0].temps : 0.005
  var mesures: [MesureNote] = []
  for (i, p) in rendu.placements.enumerated() {
    let v = rendu.voyelles[i]
    for n in p.notes {
      let a = max(n.debut + 0.25 * n.duree, v.lowerBound + 0.02), b = min(n.fin - 0.2 * n.duree, v.upperBound - 0.02)
      var valeurs: [Double] = []
      if a < b {
        let k0 = max(0, Int((a / pas).rounded(.up))), k1 = min(trames.count - 1, Int((b / pas).rounded(.down)))
        if k0 <= k1 { valeurs = (k0...k1).compactMap { trames[$0].f0.map(midi) } }
      }
      let cible = n.hauteur + transposition
      mesures.append(MesureNote(phrase: p.syllabe.phrase, syllabe: p.syllabe.texte, debut: n.debut, cible: cible,
                                mesure: valeurs.count >= 2 ? valeurs.reduce(0, +) / Double(valeurs.count) : nil))
    }
  }
  return RapportJustesse(notes: mesures)
}
