import Foundation
import AVFoundation
import UIKit

/// Records the phone's microphone (a plugged-in clip-on mic if there is one, otherwise the built-in one) as one continuous AAC-LC stream (16 kHz mono, ADTS framing),
/// cut into numbered chunk files that join byte-for-byte into the full recording.
/// Keeps running with the screen locked because the app declares the "audio" background mode
/// and the audio session stays active. Phone calls and Siri interrupt it; it resumes on its own
/// afterwards and logs the gap.
///
/// Background noise: with `filter` on (the default) the input runs through Apple's voice processing
/// (the FaceTime speakerphone path): it lowers steady noise such as fans, AC units and hum and
/// levels out near and far voices with automatic gain. The raw stream is what we record and upload;
/// nothing is cut out on the phone. Loudness per 100 ms is saved next to each chunk ("chunk-N.lvl",
/// one byte per 100 ms = dB below full scale) so the server can tell close voices from a TV across the room.
final class PodAudioEngine {
    typealias Emit = (String, [String: Any]) -> Void
    var onEvent: Emit?
    /// Called with each finished chunk: (recordingId, seq, file, startMs, durationMs)
    var onChunk: ((String, Int, URL, Int, Int) -> Void)?

    static let sampleRate: Double = 16000
    private let engine = AVAudioEngine()
    private let q = DispatchQueue(label: "whcoach.recorder.audio")
    private let pcmFormat = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: PodAudioEngine.sampleRate, channels: 1, interleaved: false)!
    private var aacFormat: AVAudioFormat?
    private var resampler: AVAudioConverter?
    private var encoder: AVAudioConverter?
    private var pendingInput: [AVAudioPCMBuffer] = []

    private(set) var recordingId: String?
    private var dir: URL?
    private var bitrate = 32000
    private var chunkSamples = 16000 * 30
    private var seq = 0
    private var samplesInChunk = 0
    private var totalSamples: Int64 = 0
    private var chunkStartMs = 0
    private var handle: FileHandle?
    private var chunkURL: URL?
    private(set) var gaps: [[String: Any]] = []
    private var interruptedAt: Date?
    private(set) var state = "idle"

    // background-noise handling and mic level
    var filter = true
    private var levels: [UInt8] = []          // one per 100 ms of the whole recording
    private var levelAcc: Double = 0
    private var levelN = 0
    private var meterAcc: Double = 0
    private var meterPeak: Float = 0
    private var meterN = 0
    private var startedAt = Date.distantPast
    private(set) var inputName = ""
    private(set) var inputExternal = false

    // live text: 16 kHz Int16 samples sent to the web layer while the app is on screen
    var sendPcm = true
    private var pcmOut: [Int16] = []
    private var appActive = true
    private var observers: [NSObjectProtocol] = []

    init() {
        let nc = NotificationCenter.default
        observers.append(nc.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: nil) { [weak self] _ in self?.q.async { self?.appActive = true } })
        observers.append(nc.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: nil) { [weak self] _ in self?.q.async { self?.appActive = false; self?.pcmOut.removeAll() } })
        observers.append(nc.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: nil) { [weak self] n in self?.interruption(n) })
        observers.append(nc.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: nil) { [weak self] _ in self?.q.async { self?.restartAfterChange(reason: "audio route changed") } })
        observers.append(nc.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: nil) { [weak self] _ in self?.q.async { self?.restartAfterChange(reason: "audio system reset") } })
    }

    var isRecording: Bool { recordingId != nil }
    var elapsedMs: Int { Int(totalSamples * 1000 / Int64(PodAudioEngine.sampleRate)) }

    // MARK: start / stop

    func start(recordingId: String, dir: URL, chunkSeconds: Int, bitrate: Int) throws {
        try q.sync {
            if self.recordingId != nil { throw NSError(domain: "PodRecorder", code: 1, userInfo: [NSLocalizedDescriptionKey: "Already recording"]) }
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            self.recordingId = recordingId; self.dir = dir
            self.bitrate = bitrate; self.chunkSamples = max(5, chunkSeconds) * Int(PodAudioEngine.sampleRate)
            self.seq = 0; self.samplesInChunk = 0; self.totalSamples = 0; self.chunkStartMs = 0; self.gaps = []
            self.pendingInput = []; self.pcmOut = []
            self.levels = []; self.levelAcc = 0; self.levelN = 0; self.meterAcc = 0; self.meterPeak = 0; self.meterN = 0
            self.startedAt = Date()
            do {
                try self.configureSession()
                try self.makeEncoder()
                try self.openChunk()
                try self.startEngine()
                self.setState("recording")
            } catch {
                self.teardown()
                throw error
            }
        }
    }

    /// Stops, flushes the encoder and returns (chunks, durationMs, gaps).
    func stop() -> (Int, Int, [[String: Any]]) {
        return q.sync {
            guard recordingId != nil else { return (0, 0, []) }
            if let at = interruptedAt { addGap(from: at, reason: "interrupted until stop"); interruptedAt = nil }
            engine.inputNode.removeTap(onBus: 0)
            engine.stop()
            drainEncoder(final: true)
            closeChunk()
            let result = (seq, elapsedMs, gaps)
            teardown()
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            setState("idle")
            return result
        }
    }

    private func teardown() {
        try? handle?.close(); handle = nil
        recordingId = nil; encoder = nil; resampler = nil
    }

    private func configureSession() throws {
        let s = AVAudioSession.sharedInstance()
        // voiceChat mode goes with voice processing (noise reduction + automatic gain).
        try s.setCategory(.playAndRecord, mode: filter ? .voiceChat : .default, options: [.defaultToSpeaker])
        // A plugged-in mic (clip-on mic receiver on USB-C or Lightning, or a wired headset mic) wins;
        // otherwise the built-in mic. No Bluetooth headset mic: it would hear the tech only.
        let ins = s.availableInputs ?? []
        if let ext = ins.first(where: { $0.portType == .usbAudio || $0.portType == .headsetMic }) { try? s.setPreferredInput(ext) }
        else if let builtIn = ins.first(where: { $0.portType == .builtInMic }) { try? s.setPreferredInput(builtIn) }
        try s.setActive(true)
        let route = s.currentRoute.inputs.first
        inputName = route?.portName ?? ""
        inputExternal = route.map { $0.portType != .builtInMic } ?? false
    }

    private func makeEncoder() throws {
        var asbd = AudioStreamBasicDescription(mSampleRate: PodAudioEngine.sampleRate, mFormatID: kAudioFormatMPEG4AAC,
                                               mFormatFlags: 0, mBytesPerPacket: 0, mFramesPerPacket: 1024, mBytesPerFrame: 0,
                                               mChannelsPerFrame: 1, mBitsPerChannel: 0, mReserved: 0)
        guard let fmt = AVAudioFormat(streamDescription: &asbd), let enc = AVAudioConverter(from: pcmFormat, to: fmt) else {
            throw NSError(domain: "PodRecorder", code: 2, userInfo: [NSLocalizedDescriptionKey: "AAC encoder unavailable"])
        }
        enc.bitRate = bitrate
        aacFormat = fmt; encoder = enc
    }

    private func startEngine() throws {
        let input = engine.inputNode
        if input.isVoiceProcessingEnabled != filter {
            do { try input.setVoiceProcessingEnabled(filter) }
            catch { filter = false; onEvent?("filter", ["on": false, "message": "Noise filter not available on this phone"]) }
        }
        if filter {
            input.isVoiceProcessingAGCEnabled = true
            input.isVoiceProcessingBypassed = false
            if #available(iOS 17.0, *) {
                // we play nothing, but keep other audio (navigation prompts) from being ducked hard
                input.voiceProcessingOtherAudioDuckingConfiguration = AVAudioVoiceProcessingOtherAudioDuckingConfiguration(enableAdvancedDucking: false, duckingLevel: .min)
            }
        }
        let inFormat = input.outputFormat(forBus: 0)
        guard inFormat.sampleRate > 0, let rs = AVAudioConverter(from: inFormat, to: pcmFormat) else {
            throw NSError(domain: "PodRecorder", code: 3, userInfo: [NSLocalizedDescriptionKey: "Microphone not available"])
        }
        rs.downmix = true          // voice processing can hand over more than one channel
        resampler = rs
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 4096, format: inFormat) { [weak self] buf, _ in
            self?.q.async { self?.process(buf) }
        }
        engine.prepare()
        try engine.start()
    }

    private func restartAfterChange(reason: String) {
        guard recordingId != nil, interruptedAt == nil else { return }
        // switching voice processing on at start fires one of these: the engine is already running fine
        if Date().timeIntervalSince(startedAt) < 1.5 && engine.isRunning { return }
        let t0 = Date()
        engine.inputNode.removeTap(onBus: 0)
        engine.stop()
        do { try configureSession(); try startEngine(); setState("recording") }
        catch { setState("error", ["message": "Microphone lost: \(error.localizedDescription)"]); interruptedAt = t0; return }
        if Date().timeIntervalSince(t0) > 0.5 { addGap(from: t0, reason: reason) }
    }

    // MARK: interruptions (phone call, Siri, alarm)

    private func interruption(_ n: Notification) {
        guard let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
        q.async {
            guard self.recordingId != nil else { return }
            if type == .began {
                self.interruptedAt = Date()
                self.setState("interrupted")
            } else {
                let from = self.interruptedAt ?? Date()
                self.interruptedAt = nil
                do {
                    try self.configureSession()
                    if !self.engine.isRunning { try self.startEngine() }
                    self.addGap(from: from, reason: "interrupted (phone call or another app)")
                    self.setState("recording")
                } catch {
                    self.interruptedAt = from
                    self.setState("error", ["message": "Could not resume the microphone. Open Whole-Home Coach."])
                }
            }
        }
    }

    private func addGap(from: Date, reason: String) {
        let ms = Int(Date().timeIntervalSince(from) * 1000)
        gaps.append(["atMs": elapsedMs, "ms": ms, "reason": reason, "at": ISO8601DateFormatter().string(from: from)])
        onEvent?("gap", ["atMs": elapsedMs, "ms": ms, "reason": reason])
    }

    // MARK: audio path

    private func process(_ buf: AVAudioPCMBuffer) {
        guard recordingId != nil, let rs = resampler else { return }
        let ratio = PodAudioEngine.sampleRate / buf.format.sampleRate
        let cap = AVAudioFrameCount(Double(buf.frameLength) * ratio + 64)
        guard let out = AVAudioPCMBuffer(pcmFormat: pcmFormat, frameCapacity: cap) else { return }
        var given = false
        var err: NSError?
        rs.convert(to: out, error: &err) { _, status in
            if given { status.pointee = .noDataNow; return nil }
            given = true; status.pointee = .haveData; return buf
        }
        if err != nil || out.frameLength == 0 { return }
        measure(out)
        pendingInput.append(out)
        drainEncoder(final: false)
        livePcm(out)
    }

    private func drainEncoder(final: Bool) {
        guard let enc = encoder, let fmt = aacFormat else { return }
        let packetSize = max(enc.maximumOutputPacketSize, 1536)
        while true {
            let out = AVAudioCompressedBuffer(format: fmt, packetCapacity: 16, maximumPacketSize: packetSize)
            var err: NSError?
            let status = enc.convert(to: out, error: &err) { [weak self] _, inStatus in
                guard let self = self else { inStatus.pointee = .endOfStream; return nil }
                if !self.pendingInput.isEmpty { inStatus.pointee = .haveData; return self.pendingInput.removeFirst() }
                inStatus.pointee = final ? .endOfStream : .noDataNow
                return nil
            }
            if out.packetCount > 0 { writePackets(out) }
            if status != .haveData || err != nil { break }
        }
    }

    private func writePackets(_ out: AVAudioCompressedBuffer) {
        guard let descs = out.packetDescriptions else { return }
        let base = out.data
        for i in 0..<Int(out.packetCount) {
            let d = descs[i]
            let len = Int(d.mDataByteSize)
            if len <= 0 { continue }
            var frame = PodAudioEngine.adtsHeader(payload: len)
            frame.append(Data(bytes: base.advanced(by: Int(d.mStartOffset)), count: len))
            handle?.write(frame)
            samplesInChunk += 1024
            totalSamples += 1024
            if samplesInChunk >= chunkSamples { closeChunk(); try? openChunk() }
        }
    }

    /// 7-byte ADTS header: AAC-LC, 16 kHz (index 8), mono. Makes each chunk playable and lets chunks join.
    static func adtsHeader(payload: Int) -> Data {
        let full = payload + 7
        let profile = 1, freq = 8, chan = 1
        var h = [UInt8](repeating: 0, count: 7)
        h[0] = 0xFF
        h[1] = 0xF1
        h[2] = UInt8((profile << 6) | (freq << 2) | (chan >> 2))
        h[3] = UInt8(((chan & 3) << 6) | ((full >> 11) & 0x3))
        h[4] = UInt8((full >> 3) & 0xFF)
        h[5] = UInt8(((full & 7) << 5) | 0x1F)
        h[6] = 0xFC
        return Data(h)
    }

    /// Loudness: one byte per 100 ms for the server (dB below full scale, 0...100),
    /// and a "level" event twice a second for the on-screen sound check.
    private func measure(_ b: AVAudioPCMBuffer) {
        guard let ch = b.floatChannelData?[0] else { return }
        for i in 0..<Int(b.frameLength) {
            let v = ch[i]
            let sq = Double(v * v)
            levelAcc += sq; levelN += 1
            meterAcc += sq; meterN += 1
            if abs(v) > meterPeak { meterPeak = abs(v) }
            if levelN == 1600 {
                levels.append(PodAudioEngine.dbByte(levelAcc / 1600))
                levelAcc = 0; levelN = 0
            }
        }
        if meterN >= 8000 {
            if appActive {
                let db = 10 * log10(max(meterAcc / Double(meterN), 1e-10))
                let pk = 20 * log10(max(Double(meterPeak), 1e-5))
                onEvent?("level", ["db": (db * 10).rounded() / 10, "peak": (pk * 10).rounded() / 10, "atMs": elapsedMs,
                                   "input": inputName, "external": inputExternal, "filter": filter])
            }
            meterAcc = 0; meterN = 0; meterPeak = 0
        }
    }

    static func dbByte(_ meanSquare: Double) -> UInt8 {
        let db = 10 * log10(max(meanSquare, 1e-10))      // 0 = full scale, -100 = silence
        return UInt8(max(0, min(100, (-db).rounded())))
    }

    private func openChunk() throws {
        guard let dir = dir else { return }
        let url = dir.appendingPathComponent(String(format: "chunk-%06d.aac", seq))
        FileManager.default.createFile(atPath: url.path, contents: nil,
                                       attributes: [.protectionKey: FileProtectionType.completeUntilFirstUserAuthentication])
        handle = try FileHandle(forWritingTo: url)
        chunkURL = url
        samplesInChunk = 0
        chunkStartMs = elapsedMs
    }

    private func closeChunk() {
        guard let h = handle, let url = chunkURL, let rid = recordingId else { return }
        try? h.synchronize(); try? h.close()
        handle = nil; chunkURL = nil
        let dur = elapsedMs - chunkStartMs
        if dur <= 0 { try? FileManager.default.removeItem(at: url); return }
        let a = min(levels.count, chunkStartMs / 100), z = min(levels.count, max(a, elapsedMs / 100))
        if z > a { try? Data(levels[a..<z]).write(to: url.deletingPathExtension().appendingPathExtension("lvl")) }
        onChunk?(rid, seq, url, chunkStartMs, dur)
        onEvent?("chunk", ["recordingId": rid, "seq": seq, "durationMs": dur])
        seq += 1
    }

    private func livePcm(_ b: AVAudioPCMBuffer) {
        guard sendPcm, appActive, let ch = b.floatChannelData?[0] else { return }
        let n = Int(b.frameLength)
        pcmOut.reserveCapacity(pcmOut.count + n)
        for i in 0..<n { pcmOut.append(Int16(max(-1, min(1, ch[i])) * 32767)) }
        if pcmOut.count >= 4000 {   // every 250 ms
            let data = pcmOut.withUnsafeBufferPointer { Data(buffer: $0) }
            pcmOut.removeAll(keepingCapacity: true)
            onEvent?("pcm", ["d": data.base64EncodedString(), "sr": 16000, "atMs": elapsedMs])
        }
    }

    private func setState(_ s: String, _ extra: [String: Any] = [:]) {
        state = s
        var d = extra; d["state"] = s; d["elapsedMs"] = elapsedMs
        d["input"] = inputName; d["external"] = inputExternal; d["filter"] = filter
        if let r = recordingId { d["recordingId"] = r }
        onEvent?("state", d)
    }
}
