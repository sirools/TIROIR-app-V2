// La voix de Torix, hors ligne : AVSpeechSynthesizer d'Apple, en écrivant le
// son dans des tampons (write(_:toBufferCallback:)) au lieu de le jouer.
//
// Chaque syllabe est dite seule. Si elle porte une prononciation en API
// (darija en arabizi, ou « syllabe=API » dans les paroles), elle est passée
// à la voix par l'attribut AVSpeechSynthesisIPANotationAttribute : la voix
// prononce alors exactement ces sons.
//
// Les voix « améliorées » et « premium » se téléchargent une fois (Réglages
// Système → Accessibilité → Contenu énoncé → Voix du système → Gérer les
// voix) puis marchent en mode avion. Les voix Siri sont listées par macOS
// mais muettes pour une app : on les écarte.
#if canImport(AVFoundation)
import AVFoundation
import ChantCore

public final class SyntheseApple: @unchecked Sendable {
  private let synth = AVSpeechSynthesizer()
  public let voix: AVSpeechSynthesisVoice
  /// Débit de la parole (0,5 = normal). Un peu lent : syllabes plus nettes.
  public var debit: Float = 0.42
  private var cache: [String: [Float]] = [:]

  public init(voix: AVSpeechSynthesisVoice) { self.voix = voix }

  /// Voix installées pour une langue (« fr », « ar »), les meilleures d'abord.
  public static func voixDisponibles(langue: String) -> [AVSpeechSynthesisVoice] {
    let prefixe = String(langue.prefix(2)).lowercased()
    func rang(_ v: AVSpeechSynthesisVoice) -> Int {
      let qualite: Int
      switch v.quality {
      case .premium: qualite = 0
      case .enhanced: qualite = 1
      default: qualite = 2
      }
      // Voix Apple classiques d'abord ; les voix « Eloquence » (Grandma,
      // Rocko…) sont des voix de démonstration, à la fin.
      let famille = v.identifier.contains(".eloquence.") ? 1 : 0
      return (qualite * 2 + famille) * 2 + (v.language.lowercased() == langue.lowercased() ? 0 : 1)
    }
    return AVSpeechSynthesisVoice.speechVoices()
      .filter { $0.language.lowercased().hasPrefix(prefixe) }
      // Les voix Siri sont listées mais ne produisent rien pour une app.
      .filter { !$0.identifier.lowercased().contains("siri") }
      .sorted { (rang($0), $0.name) < (rang($1), $1.name) }
  }

  public static func voixParDefaut(pour langue: Langue) -> AVSpeechSynthesisVoice? {
    voixDisponibles(langue: langue.langueVoix).first
  }

  /// Une syllabe dite, à 48 kHz, silences de début et de fin rognés.
  public func dire(_ s: Syllabe) async throws -> [Float] {
    let cle = s.texte + "|" + (s.ipa ?? "")
    if let x = cache[cle] { return x }
    let x = rogner(try await ecrire(enonce(texte: s.texte, ipa: s.ipa)))
    cache[cle] = x
    return x
  }

  /// Mode « Lire » : un texte entier, à 48 kHz.
  public func lire(_ texte: String) async throws -> [Float] {
    let u = enonce(texte: texte, ipa: nil)
    u.rate = AVSpeechUtteranceDefaultSpeechRate
    return try await ecrire(u)
  }

  private func enonce(texte: String, ipa: String?) -> AVSpeechUtterance {
    let u: AVSpeechUtterance
    if let ipa, !ipa.isEmpty {
      let a = NSMutableAttributedString(string: texte)
      a.addAttribute(NSAttributedString.Key(rawValue: AVSpeechSynthesisIPANotationAttribute), value: ipa,
                     range: NSRange(location: 0, length: a.length))
      u = AVSpeechUtterance(attributedString: a)
    } else {
      u = AVSpeechUtterance(string: texte)
    }
    u.voice = voix
    u.rate = debit
    u.pitchMultiplier = 1
    u.volume = 1
    u.preUtteranceDelay = 0
    u.postUtteranceDelay = 0
    u.prefersAssistiveTechnologySettings = false
    return u
  }

  private func ecrire(_ u: AVSpeechUtterance) async throws -> [Float] {
    let collecte = Collecte()
    let (brut, frequence): ([Float], Double) = try await withCheckedThrowingContinuation { suite in
      collecte.suite = suite
      synth.write(u) { tampon in
        guard let pcm = tampon as? AVAudioPCMBuffer else { return }
        if pcm.frameLength == 0 { collecte.terminer() } else { collecte.ajouter(pcm) }
      }
      // Filet : certaines versions n'envoient pas le tampon vide final.
      DispatchQueue.global().asyncAfter(deadline: .now() + 20) { collecte.terminer() }
    }
    return reechantillonner(brut, de: frequence, vers: frequenceRendu)
  }
}

/// Rassemble les tampons de la synthèse, et ne reprend la suite qu'une fois.
private final class Collecte: @unchecked Sendable {
  private let verrou = NSLock()
  private var x: [Float] = []
  private var frequence: Double = 22_050
  private var fini = false
  var suite: CheckedContinuation<([Float], Double), Error>?

  func ajouter(_ b: AVAudioPCMBuffer) {
    verrou.lock(); defer { verrou.unlock() }
    guard !fini else { return }
    frequence = b.format.sampleRate
    x += mono(b)
  }

  func terminer() {
    verrou.lock()
    guard !fini else { verrou.unlock(); return }
    fini = true
    let (son, f, s) = (x, frequence, suite)
    verrou.unlock()
    if son.isEmpty { s?.resume(throwing: ErreurAudio.synthese("la voix n’a rien produit")) } else { s?.resume(returning: (son, f)) }
  }
}

/// Retire le silence avant et après (seuil −50 dBFS), en gardant 5 ms.
func rogner(_ x: [Float]) -> [Float] {
  let seuil: Float = 0.003
  guard let a = x.firstIndex(where: { abs($0) > seuil }), let b = x.lastIndex(where: { abs($0) > seuil }) else { return [] }
  let marge = Int(0.005 * frequenceRendu)
  return Array(x[max(0, a - marge)...min(x.count - 1, b + marge)])
}
#endif
