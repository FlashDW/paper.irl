import AppKit
import SwiftUI

// Pictures of what the lock screen shows while drawing (ios/App/LockScreen/DrawingCard.swift), made on a
// Mac without an iPhone: .github/workflows/ios.yml builds it with those files and runs it, with the
// picture to make as its argument. Each card is as wide as on the smallest iPhone; one taller than iOS
// shows (160 points) fails.

private func english(_ team: String = "Green") -> DrawingNow.Words {
    .init(title: "Drawing · Team \(team)", stopped: "Drawing stopped", closed: "Paper.irl was closed. Open it to keep drawing.",
          pixels: "Pixels", distance: "Distance", loops: "Loops")
}
private let spanish = DrawingNow.Words(
    title: "Dibujando · Amarillo", stopped: "El dibujo se detuvo", closed: "Paper.irl se cerró. Ábrela para seguir dibujando.",
    pixels: "Píxeles", distance: "Distancia", loops: "Circuitos")

private func drawing(_ words: DrawingNow.Words, _ color: Int, shape: String? = nil, locale: String = "en-US", minutes: Double = 12.6,
                     _ painted: Int = 1284, _ meters: Double = 1244, _ loops: Int = 2, ended: String? = nil) -> DrawingNow {
    let now = Date()
    return DrawingNow(words: words, color: color, shape: shape, locale: locale, since: now.addingTimeInterval(-minutes * 60),
                      painted: painted, meters: meters, loops: loops, ended: ended.map { .init(at: now, why: $0) })
}

private struct Sample {
    let now: DrawingNow
    var silent = false
}
private let samples = [
    Sample(now: drawing(english(), 0x2e9d48)),
    Sample(now: drawing(spanish, 0xf2c200, locale: "es-MX", minutes: 754, 1_284_000, 112_440, 128)),
    Sample(now: drawing(english(), 0x2e9d48, ended: "You haven’t moved for an hour. Open Paper.irl to start again.")),
    Sample(now: drawing(spanish, 0xf2c200, locale: "es-MX", ended: "No hubo señal durante demasiado tiempo. Abre Paper.irl para volver a dibujar.")),
    Sample(now: drawing(english(), 0x2e9d48), silent: true),
    Sample(now: drawing(english(), 0x46bd82, shape: "green")),
    Sample(now: drawing(spanish, 0xffd633, shape: "yellow", locale: "es-MX")),
    Sample(now: drawing(english("Red"), 0xc92a20, shape: "red")),
    Sample(now: drawing(english("Blue"), 0x1450b4, shape: "blue", 0, 0, 0))
]

private struct Cards: View {
    let width: CGFloat
    let scheme: ColorScheme
    var body: some View {
        VStack(spacing: 10) {
            ForEach(samples.indices, id: \.self) { card(samples[$0], width) }
        }
        .padding(12)
        .background(scheme == .dark ? Color(white: 0.3) : Color(white: 0.75))
        .environment(\.colorScheme, scheme)
    }
}
private func card(_ sample: Sample, _ width: CGFloat) -> some View {
    DrawingCard(now: sample.now, silent: sample.silent)
        .padding(DrawingCard.margins)
        .frame(width: width)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(Color(nsColor: .textBackgroundColor)))
}

@main
struct Check {
    @MainActor static func main() {
        var failed = false
        for (i, sample) in samples.enumerated() {
            // (With the usual size of text, and with the biggest the card goes along with: xLarge.)
            let heights = [1, 19.0 / 17].map { (scale: CGFloat) -> CGFloat in
                macTextScale = scale
                return NSHostingView(rootView: card(sample, 304)).fittingSize.height
            }
            macTextScale = 1
            print("card \(i): \(heights.map { "\(Int($0.rounded(.up)))" }.joined(separator: ", with big text ")) points high")
            if heights.contains(where: { $0 > 160 }) { failed = true }
        }
        let all = HStack(alignment: .top, spacing: 0) {
            Cards(width: 304, scheme: .light)
            Cards(width: 304, scheme: .dark)
        }
        let renderer = ImageRenderer(content: all)
        renderer.scale = 2
        guard let image = renderer.cgImage,
              let png = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) else {
            print("No picture.")
            exit(1)
        }
        try? png.write(to: URL(fileURLWithPath: CommandLine.arguments[1]))
        print("The picture: \(image.width) by \(image.height)")
        exit(failed ? 1 : 0)
    }
}
