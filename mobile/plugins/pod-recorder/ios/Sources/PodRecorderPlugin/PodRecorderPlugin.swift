import Foundation
import AVFoundation
import Capacitor

/// JavaScript: Capacitor.Plugins.PodRecorder
///   checkMic() / requestMic()                 -> {mic: 'granted' | 'denied' | 'prompt'}
///   start({recordingId, uploadUrl, uploadToken, chunkSeconds?, bitrate?, pcm?, filter?}) -> {startedAt, input, external, filter}
///     filter (default true): Apple voice processing, which lowers steady background noise and evens out voice levels
///   stop()                                     -> {recordingId, chunks, durationMs, gaps}
///   status()                                   -> {state, recordingId, elapsedMs, pending}
///   setPcm({on})  live 16 kHz audio to the web layer for on-screen live text
///   flush()       retry uploads now
///   micInfo()     -> {input, external, inputs: [{name, type}]}  which mic would be used
/// Events: state, chunk, upload, uploaded, gap, pcm, level ({db, peak} twice a second while on screen), filter
@objc(PodRecorderPlugin)
public class PodRecorderPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PodRecorderPlugin"
    public let jsName = "PodRecorder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "checkMic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestMic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setPcm", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "flush", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "micInfo", returnType: CAPPluginReturnPromise)
    ]
    private let engine = PodAudioEngine()
    private let uploader = ChunkUploader()

    override public func load() {
        engine.onEvent = { [weak self] name, data in self?.notifyListeners(name, data: data) }
        uploader.onEvent = { [weak self] name, data in self?.notifyListeners(name, data: data) }
        engine.onChunk = { [weak self] rid, seq, url, startMs, durMs in
            self?.uploader.add(recordingId: rid, seq: seq, file: url, startMs: startMs, durationMs: durMs)
        }
        uploader.resumeAll()
    }

    private func micState() -> String {
        if #available(iOS 17.0, *) {
            switch AVAudioApplication.shared.recordPermission {
            case .granted: return "granted"
            case .denied: return "denied"
            default: return "prompt"
            }
        }
        switch AVAudioSession.sharedInstance().recordPermission {
        case .granted: return "granted"
        case .denied: return "denied"
        default: return "prompt"
        }
    }

    @objc func checkMic(_ call: CAPPluginCall) { call.resolve(["mic": micState()]) }

    @objc func requestMic(_ call: CAPPluginCall) {
        let done: (Bool) -> Void = { granted in call.resolve(["mic": granted ? "granted" : "denied"]) }
        if #available(iOS 17.0, *) { AVAudioApplication.requestRecordPermission(completionHandler: done) }
        else { AVAudioSession.sharedInstance().requestRecordPermission(done) }
    }

    @objc func start(_ call: CAPPluginCall) {
        guard let rid = call.getString("recordingId"), let url = call.getString("uploadUrl"), let token = call.getString("uploadToken") else {
            call.reject("recordingId, uploadUrl and uploadToken are required"); return
        }
        if micState() != "granted" { call.reject("Microphone not allowed", "MIC_DENIED"); return }
        engine.sendPcm = call.getBool("pcm", true)
        engine.filter = call.getBool("filter", true)
        uploader.begin(recordingId: rid, uploadUrl: url, token: token)
        do {
            try engine.start(recordingId: rid, dir: uploader.dir(for: rid),
                             chunkSeconds: call.getInt("chunkSeconds", 30), bitrate: call.getInt("bitrate", 32000))
            call.resolve(["startedAt": ISO8601DateFormatter().string(from: Date()), "recordingId": rid,
                          "input": engine.inputName, "external": engine.inputExternal, "filter": engine.filter])
        } catch {
            uploader.finish(recordingId: rid, total: 0, durationMs: 0, gaps: [])
            call.reject(error.localizedDescription, "START_FAILED")
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        guard let rid = engine.recordingId else { call.resolve(["stopped": false]); return }
        let (chunks, ms, gaps) = engine.stop()
        uploader.finish(recordingId: rid, total: chunks, durationMs: ms, gaps: gaps)
        call.resolve(["stopped": true, "recordingId": rid, "chunks": chunks, "durationMs": ms, "gaps": gaps])
    }

    @objc func status(_ call: CAPPluginCall) {
        var d: [String: Any] = ["state": engine.state, "elapsedMs": engine.elapsedMs, "pending": uploader.pending(), "mic": micState(),
                                "input": engine.inputName, "external": engine.inputExternal, "filter": engine.filter]
        if let r = engine.recordingId { d["recordingId"] = r }
        call.resolve(d)
    }

    @objc func setPcm(_ call: CAPPluginCall) { engine.sendPcm = call.getBool("on", true); call.resolve() }

    @objc func flush(_ call: CAPPluginCall) { uploader.flush(); call.resolve() }

    @objc func micInfo(_ call: CAPPluginCall) {
        let ins = AVAudioSession.sharedInstance().availableInputs ?? []
        let ext = ins.first(where: { $0.portType == .usbAudio || $0.portType == .headsetMic })
        let use = ext ?? ins.first(where: { $0.portType == .builtInMic })
        call.resolve(["input": use?.portName ?? "", "external": ext != nil,
                      "inputs": ins.map { ["name": $0.portName, "type": $0.portType.rawValue] }])
    }
}
