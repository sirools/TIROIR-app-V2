// L'écran : « Lire / Chanter », import de la voix de référence (ou d'un
// MIDI), langue, écoute, export. Plus la liste des notes extraites, à
// corriger avant de chanter.
#if os(macOS)
import ChantCore
import SwiftUI

struct AppTorix: App {
  var body: some Scene {
    WindowGroup("Torix") { Ecran() }
  }
}

struct Ecran: View {
  @StateObject private var a = Atelier()

  var body: some View {
    VStack(alignment: .leading, spacing: 14) {
      HStack(spacing: 16) {
        Picker("Mode", selection: $a.mode) { ForEach(Mode.allCases) { Text($0.rawValue).tag($0) } }
          .pickerStyle(.segmented).labelsHidden().frame(width: 200)
        Picker("Langue", selection: $a.langue) { ForEach(Langue.allCases, id: \.self) { Text($0.nom).tag($0) } }
          .frame(width: 230)
        Picker("Voix", selection: $a.voixID) {
          if a.voix.isEmpty { Text("Aucune voix installée").tag("") }
          ForEach(a.voix, id: \.identifier) { v in Text("\(v.name) — \(v.language)").tag(v.identifier) }
        }
        .frame(maxWidth: 320)
      }
      TextField("Titre", text: $a.titre).textFieldStyle(.roundedBorder).frame(maxWidth: 420)

      if a.mode == .lire {
        Text("Texte à lire").font(.headline)
        TextEditor(text: $a.texteLecture).font(.body).frame(minHeight: 200).border(Color.secondary.opacity(0.3))
      } else {
        Chant(a: a)
      }

      HStack(spacing: 10) {
        Button(a.enEcoute ? "Arrêter" : "Écouter") { a.enEcoute ? a.arreter() : a.ecouter() }
          .keyboardShortcut(.space, modifiers: [])
        Button("Exporter…") { a.exporter() }.keyboardShortcut("e")
        if let o = a.occupe {
          ProgressView().controlSize(.small)
          Text(o).foregroundStyle(.secondary)
        }
      }.disabled(a.occupe != nil && !a.enEcoute)

      if !a.message.isEmpty {
        ScrollView { Text(a.message).font(.system(.callout, design: .monospaced)).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }
          .frame(maxHeight: 110)
      }
    }
    .padding(18)
    .frame(minWidth: 820, minHeight: 700)
  }
}

private struct Chant: View {
  @ObservedObject var a: Atelier

  var body: some View {
    HStack {
      Button("Voix de référence ou MIDI…") { a.importerSource() }
      Text(a.source?.lastPathComponent ?? "aucun fichier").foregroundStyle(.secondary).lineLimit(1)
      Spacer()
      Button("Relire un alignement…") { a.importerAlignement() }
    }
    HStack(alignment: .top, spacing: 18) {
      VStack(alignment: .leading, spacing: 6) {
        Text("Paroles — une phrase par ligne ; tirets pour couper (cri-quet) ; syllabe=API pour imposer un son").font(.caption).foregroundStyle(.secondary)
        TextEditor(text: $a.paroles).font(.body).frame(minHeight: 150).border(Color.secondary.opacity(0.3))
        if a.alignementManuel != nil { Text("Alignement relu : il remplace le découpage des paroles.").font(.caption).foregroundStyle(.orange) }
        HStack {
          Text("Grille 90 BPM")
          Slider(value: $a.quantification, in: 0...1, step: 0.25).frame(width: 140)
          Text(a.quantification == 0 ? "libre" : "\(Int(a.quantification * 100)) %").monospacedDigit().frame(width: 44, alignment: .leading)
        }
        HStack {
          Text("Vibrato")
          Slider(value: $a.vibrato, in: 0...40, step: 5).frame(width: 140)
          Text("\(Int(a.vibrato)) cents").monospacedDigit()
        }
      }
      Notes(a: a).frame(minWidth: 380)
    }
  }
}

private struct Notes: View {
  @ObservedObject var a: Atelier

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("Notes extraites (corrigeables)").font(.headline)
      if let m = a.melodie {
        ScrollView {
          LazyVStack(alignment: .leading, spacing: 2) {
            ForEach(Array(m.notes.enumerated()), id: \.offset) { i, n in
              HStack(spacing: 8) {
                Text("\(i + 1)").monospacedDigit().frame(width: 28, alignment: .trailing).foregroundStyle(.secondary)
                Stepper(nomDeNote(n.hauteur), onIncrement: { a.modifierNote(i) { $0.hauteur = ($0.hauteur + 1).rounded() } },
                        onDecrement: { a.modifierNote(i) { $0.hauteur = ($0.hauteur - 1).rounded() } })
                  .frame(width: 90)
                TextField("début", value: Binding(get: { n.debut }, set: { v in a.modifierNote(i) { $0.debut = max(0, v) } }),
                          format: .number.precision(.fractionLength(3)))
                  .frame(width: 70)
                TextField("durée", value: Binding(get: { n.duree }, set: { v in a.modifierNote(i) { $0.duree = v } }),
                          format: .number.precision(.fractionLength(3)))
                  .frame(width: 60)
                Button("÷") { a.scinder(i) }.help("Couper la note en deux")
                Button("✕") { a.supprimer(i) }.help("Supprimer la note")
              }
              .textFieldStyle(.roundedBorder)
            }
          }
        }
        .frame(minHeight: 230)
      } else {
        Text("Importe la voix de référence : Torix en extrait les notes ici.").foregroundStyle(.secondary).frame(minHeight: 230, alignment: .top)
      }
    }
  }
}
#endif
