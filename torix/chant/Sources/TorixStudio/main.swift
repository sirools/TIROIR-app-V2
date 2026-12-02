// Torix Studio — l'écran du module de relecture, en natif : « Lire » ou
// « Chanter », hors ligne. Lancer : `swift run -c release TorixStudio`, ou
// ouvrir Package.swift dans Xcode et choisir le schéma TorixStudio.
#if os(macOS)
import AppKit
NSApplication.shared.setActivationPolicy(.regular)
NSApplication.shared.activate(ignoringOtherApps: true)
AppTorix.main()
#else
print("Torix Studio ne tourne que sur Mac (AVSpeechSynthesizer, SwiftUI). Sous Linux : torix-chant --voix-test.")
#endif
