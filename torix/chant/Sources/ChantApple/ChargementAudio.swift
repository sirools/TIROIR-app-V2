// Lecture de la voix de référence : M4A / MP4 du dictaphone (AAC ou ALAC),
// WAV, AIFF… tout ce que lit Core Audio, ramené en mono à 48 kHz.
//
// Le décalage d'encodage de l'AAC (« priming ») est retiré par AVAudioFile,
// comme le fait Ableton : le premier échantillon lu ici est celui qu'Ableton
// place au début du clip.
#if canImport(AVFoundation)
import AVFoundation
import ChantCore

public enum ErreurAudio: Error, CustomStringConvertible {
  case illisible(String)
  case synthese(String)
  public var description: String {
    switch self {
    case .illisible(let m): return "Fichier audio illisible : \(m)"
    case .synthese(let m): return "Synthèse vocale : \(m)"
    }
  }
}

/// Fichier audio → mono, 48 kHz.
public func chargerAudio(_ url: URL) throws -> [Float] {
  let fichier = try AVAudioFile(forReading: url)
  let format = fichier.processingFormat
  guard fichier.length > 0,
        let tampon = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(fichier.length)) else {
    throw ErreurAudio.illisible("\(url.lastPathComponent) est vide")
  }
  try fichier.read(into: tampon)
  return reechantillonner(mono(tampon), de: format.sampleRate, vers: frequenceRendu)
}

/// Un tampon PCM (flottant ou entier, un ou plusieurs canaux) → mono flottant.
func mono(_ b: AVAudioPCMBuffer) -> [Float] {
  let n = Int(b.frameLength), c = Int(b.format.channelCount)
  guard n > 0, c > 0 else { return [] }
  var x = [Float](repeating: 0, count: n)
  let entrelace = b.format.isInterleaved
  func ajouter(_ lire: (Int, Int) -> Float) {
    for i in 0..<n {
      var s: Float = 0
      for k in 0..<c { s += lire(k, i) }
      x[i] = s / Float(c)
    }
  }
  if let f = b.floatChannelData {
    ajouter { k, i in entrelace ? f[0][i * c + k] : f[k][i] }
  } else if let e = b.int16ChannelData {
    ajouter { k, i in Float(entrelace ? e[0][i * c + k] : e[k][i]) / 32768 }
  } else if let e = b.int32ChannelData {
    ajouter { k, i in Float(entrelace ? e[0][i * c + k] : e[k][i]) / 2_147_483_648 }
  }
  return x
}
#endif
