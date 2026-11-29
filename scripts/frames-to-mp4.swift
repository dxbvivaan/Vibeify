import Foundation
import AVFoundation
import CoreVideo
import ImageIO

guard CommandLine.arguments.count >= 4 else {
    fputs("Usage: frames-to-mp4 <frames_dir> <output.mp4> <fps> [audio.wav]\n", stderr)
    exit(1)
}

let framesDir = CommandLine.arguments[1]
let outputPath = CommandLine.arguments[2]
let fps = Int32(CommandLine.arguments[3]) ?? 30
let audioPath: String? = CommandLine.arguments.count >= 5 ? CommandLine.arguments[4] : nil

let fm = FileManager.default
let files = try fm.contentsOfDirectory(atPath: framesDir)
    .filter { $0.hasSuffix(".png") || $0.hasSuffix(".jpg") }
    .sorted()

guard !files.isEmpty else {
    fputs("No frame images found in \(framesDir)\n", stderr)
    exit(1)
}

let firstURL = URL(fileURLWithPath: framesDir).appendingPathComponent(files[0])
guard let firstSrc = CGImageSourceCreateWithURL(firstURL as CFURL, nil),
      let firstImg = CGImageSourceCreateImageAtIndex(firstSrc, 0, nil) else {
    fputs("Failed to read first frame\n", stderr)
    exit(1)
}

let width = firstImg.width
let height = firstImg.height

let tempVideoPath = audioPath != nil ? outputPath + ".silent.mp4" : outputPath
let tempVideoURL = URL(fileURLWithPath: tempVideoPath)
let finalOutputURL = URL(fileURLWithPath: outputPath)
if fm.fileExists(atPath: tempVideoPath) { try fm.removeItem(at: tempVideoURL) }
if fm.fileExists(atPath: outputPath) { try fm.removeItem(at: finalOutputURL) }

let writer = try AVAssetWriter(outputURL: tempVideoURL, fileType: .mp4)
let settings: [String: Any] = [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: 5_000_000,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalKey: fps
    ]
]

let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
input.expectsMediaDataInRealTime = false

let attrs: [String: Any] = [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height
]
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attrs)

guard writer.canAdd(input) else {
    fputs("Cannot add writer input\n", stderr)
    exit(1)
}
writer.add(input)
writer.startWriting()
writer.startSession(atSourceTime: .zero)

func makePixelBuffer(from cgImage: CGImage, pool: CVPixelBufferPool?) -> CVPixelBuffer? {
    var pb: CVPixelBuffer?
    let status: CVReturn = pool != nil
        ? CVPixelBufferPoolCreatePixelBuffer(nil, pool!, &pb)
        : CVPixelBufferCreate(nil, width, height, kCVPixelFormatType_32ARGB, nil, &pb)
    guard status == kCVReturnSuccess, let buffer = pb else { return nil }
    CVPixelBufferLockBaseAddress(buffer, [])
    defer { CVPixelBufferUnlockBaseAddress(buffer, []) }
    guard let data = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    guard let ctx = CGContext(
        data: data, width: width, height: height, bitsPerComponent: 8,
        bytesPerRow: CVPixelBufferGetBytesPerRow(buffer), space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
    ) else { return nil }
    ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))
    return buffer
}

for (index, file) in files.enumerated() {
    while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.005) }
    let url = URL(fileURLWithPath: framesDir).appendingPathComponent(file)
    guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
          let img = CGImageSourceCreateImageAtIndex(src, 0, nil),
          let pb = makePixelBuffer(from: img, pool: adaptor.pixelBufferPool) else {
        fputs("Failed to process frame \(file)\n", stderr)
        exit(1)
    }
    let time = CMTime(value: CMTimeValue(index), timescale: fps)
    if !adaptor.append(pb, withPresentationTime: time) {
        fputs("Failed to append frame \(index): \(String(describing: writer.error))\n", stderr)
        exit(1)
    }
}

input.markAsFinished()
let writeSem = DispatchSemaphore(value: 0)
writer.finishWriting { writeSem.signal() }
writeSem.wait()

if writer.status != .completed {
    fputs("Writer failed: \(String(describing: writer.error))\n", stderr)
    exit(1)
}

if let audioPath = audioPath, fm.fileExists(atPath: audioPath) {
    let comp = AVMutableComposition()
    let videoAsset = AVURLAsset(url: tempVideoURL)
    let audioAsset = AVURLAsset(url: URL(fileURLWithPath: audioPath))

    let vDur = videoAsset.duration
    if let vTrack = videoAsset.tracks(withMediaType: .video).first,
       let compV = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) {
        try compV.insertTimeRange(CMTimeRange(start: .zero, duration: vDur), of: vTrack, at: .zero)
    }
    if let aTrack = audioAsset.tracks(withMediaType: .audio).first,
       let compA = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
        let aDur = min(audioAsset.duration, vDur)
        try compA.insertTimeRange(CMTimeRange(start: .zero, duration: aDur), of: aTrack, at: .zero)
    }

    guard let exporter = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetHighestQuality) else {
        fputs("Failed to create AVAssetExportSession\n", stderr)
        exit(1)
    }
    exporter.outputURL = finalOutputURL
    exporter.outputFileType = .mp4
    let expSem = DispatchSemaphore(value: 0)
    exporter.exportAsynchronously { expSem.signal() }
    expSem.wait()

    try? fm.removeItem(at: tempVideoURL)
    if exporter.status != .completed {
        fputs("Audio mux failed: \(String(describing: exporter.error))\n", stderr)
        exit(1)
    }
    print("Encoded \(files.count) frames + audio -> \(outputPath)")
} else {
    print("Encoded \(files.count) frames -> \(outputPath)")
}
