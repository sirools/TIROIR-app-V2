// Écoute d'un son mono à 48 kHz (bouton « Écouter »), par AVAudioEngine.
#if canImport(AVFoundation)
import AVFoundation
import ChantCore

public final class Lecteur {
  private let moteur = AVAudioEngine()
  private let joueur = AVAudioPlayerNode()
  private let format = AVAudioFormat(standardFormatWithSampleRate: frequenceRendu, channels: 1)!

  public init() {
    moteur.attach(joueur)
    moteur.connect(joueur, to: moteur.mainMixerNode, format: format)
  }

  public func jouer(_ x: [Float], fin: (@Sendable () -> Void)? = nil) throws {
    arreter()
    guard !x.isEmpty, let b = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(x.count)) else { return }
    b.frameLength = AVAudioFrameCount(x.count)
    x.withUnsafeBufferPointer { p in b.floatChannelData![0].update(from: p.baseAddress!, count: x.count) }
    if !moteur.isRunning { try moteur.start() }
    joueur.scheduleBuffer(b, at: nil, options: [], completionCallbackType: .dataPlayedBack) { _ in fin?() }
    joueur.play()
  }

  public func arreter() {
    joueur.stop()
  }
}
#endif
