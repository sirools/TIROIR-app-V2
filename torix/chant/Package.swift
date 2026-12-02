// swift-tools-version:5.9
// Torix Chant — mode « chant » de Torix : rechanter une mélodie de référence
// (voix du dictaphone ou MIDI) avec la voix de synthèse de Torix, hors ligne.
//
//   ChantCore     logique pure (Foundation seule) : hauteur, notes, syllabes,
//                 alignement, PSOLA, WAV / MIDI / JSON. Testée sur macOS et Linux.
//   ChantApple    ce qui demande AVFoundation : lecture du M4A, synthèse vocale
//                 d'Apple (AVSpeechSynthesizer), écoute.
//   torix-chant   outil en ligne de commande.
//   TorixStudio   petite app macOS (SwiftUI) : « Lire / Chanter ».
//
// Aucune dépendance externe, aucun appel réseau.
import PackageDescription

let package = Package(
  name: "TorixChant",
  platforms: [.macOS(.v14)],
  products: [
    .library(name: "ChantCore", targets: ["ChantCore"]),
    .executable(name: "torix-chant", targets: ["torix-chant"]),
    .executable(name: "TorixStudio", targets: ["TorixStudio"]),
  ],
  targets: [
    .target(name: "ChantCore"),
    .target(name: "ChantApple", dependencies: ["ChantCore"]),
    .executableTarget(name: "torix-chant", dependencies: ["ChantCore", "ChantApple"]),
    .executableTarget(name: "TorixStudio", dependencies: ["ChantCore", "ChantApple"]),
    .testTarget(name: "ChantCoreTests", dependencies: ["ChantCore"], resources: [.copy("Ressources")]),
    .testTarget(name: "ChantAppleTests", dependencies: ["ChantCore", "ChantApple"]),
  ]
)
