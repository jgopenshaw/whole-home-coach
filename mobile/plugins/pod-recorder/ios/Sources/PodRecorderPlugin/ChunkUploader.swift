import Foundation
import Network
import UIKit

/// Uploads finished chunks to the backend, one at a time, oldest first, and keeps trying.
/// Survives no signal, app restarts and phone restarts: every recording has a manifest on disk,
/// and a chunk file is deleted only after the server confirmed it. After the last chunk, a
/// "finish" call tells the server the total, which starts the full transcript.
final class ChunkUploader {
    struct Chunk: Codable { var seq: Int; var file: String; var startMs: Int; var durationMs: Int; var done: Bool }
    struct Manifest: Codable {
        var recordingId: String
        var uploadUrl: String
        var token: String
        var chunks: [Chunk]
        var finished: Bool
        var total: Int?
        var durationMs: Int?
        var gapsJson: String?
        var createdAt: Date
    }

    var onEvent: ((String, [String: Any]) -> Void)?
    private let q = DispatchQueue(label: "whcoach.recorder.upload")
    private var manifests: [String: Manifest] = [:]
    private var busy = false
    private var failures = 0
    private var retryAt: Date?
    private let monitor = NWPathMonitor()
    private var bgTask: UIBackgroundTaskIdentifier = .invalid
    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.default
        c.waitsForConnectivity = true
        c.timeoutIntervalForRequest = 60
        c.timeoutIntervalForResource = 300
        return URLSession(configuration: c)
    }()

    static func root() -> URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("PodRecorder", isDirectory: true)
    }
    func dir(for rid: String) -> URL { ChunkUploader.root().appendingPathComponent(rid, isDirectory: true) }

    init() {
        monitor.pathUpdateHandler = { [weak self] path in if path.status == .satisfied { self?.q.async { self?.retryAt = nil; self?.kick() } } }
        monitor.start(queue: q)
    }

    /// Load every recording left from earlier runs and continue uploading it.
    func resumeAll() {
        q.async {
            let fm = FileManager.default
            guard let dirs = try? fm.contentsOfDirectory(at: ChunkUploader.root(), includingPropertiesForKeys: nil) else { return }
            for d in dirs {
                let mf = d.appendingPathComponent("manifest.json")
                if let data = try? Data(contentsOf: mf), let m = try? JSONDecoder().decode(Manifest.self, from: data) {
                    var m2 = m
                    // a recording that was cut off by a crash: register chunk files that are on disk but not listed
                    if !m2.finished, let files = try? fm.contentsOfDirectory(atPath: d.path) {
                        for f in files where f.hasPrefix("chunk-") && f.hasSuffix(".aac") {
                            let seq = Int(f.dropFirst(6).dropLast(4)) ?? -1
                            if seq >= 0 && !m2.chunks.contains(where: { $0.seq == seq }) {
                                m2.chunks.append(Chunk(seq: seq, file: f, startMs: -1, durationMs: -1, done: false))
                            }
                        }
                        m2.chunks.sort { $0.seq < $1.seq }
                        // the app was killed mid-recording: close the recording with what is on disk
                        m2.finished = true
                        m2.total = (m2.chunks.map { $0.seq }.max() ?? -1) + 1
                        self.save(m2)
                    }
                    self.manifests[m.recordingId] = m2
                }
            }
            self.kick()
        }
    }

    func begin(recordingId: String, uploadUrl: String, token: String) {
        q.sync {
            let m = Manifest(recordingId: recordingId, uploadUrl: uploadUrl, token: token, chunks: [], finished: false,
                             total: nil, durationMs: nil, gapsJson: nil, createdAt: Date())
            manifests[recordingId] = m
            save(m)
        }
    }

    func add(recordingId: String, seq: Int, file: URL, startMs: Int, durationMs: Int) {
        q.async {
            guard var m = self.manifests[recordingId] else { return }
            m.chunks.append(Chunk(seq: seq, file: file.lastPathComponent, startMs: startMs, durationMs: durationMs, done: false))
            self.manifests[recordingId] = m; self.save(m)
            self.kick()
        }
    }

    func finish(recordingId: String, total: Int, durationMs: Int, gaps: [[String: Any]]) {
        q.async {
            guard var m = self.manifests[recordingId] else { return }
            m.finished = true; m.total = total; m.durationMs = durationMs
            if let d = try? JSONSerialization.data(withJSONObject: gaps) { m.gapsJson = String(data: d, encoding: .utf8) }
            self.manifests[recordingId] = m; self.save(m)
            self.kick()
        }
    }

    func pending() -> [[String: Any]] {
        return q.sync {
            manifests.values.map { m in
                ["recordingId": m.recordingId, "waiting": m.chunks.filter { !$0.done }.count,
                 "uploaded": m.chunks.filter { $0.done }.count, "finished": m.finished]
            }
        }
    }

    func flush() { q.async { self.retryAt = nil; self.failures = 0; self.kick() } }

    // MARK: worker

    private func kick() {
        if busy { return }
        if let r = retryAt, r > Date() { return }
        // next chunk to send: oldest recording first
        let ordered = manifests.values.sorted { $0.createdAt < $1.createdAt }
        for m in ordered {
            if let c = m.chunks.first(where: { !$0.done }) { send(m, c); return }
            if m.finished { sendFinish(m); return }
        }
        endBackgroundTask()
    }

    private func send(_ m: Manifest, _ c: Chunk) {
        let file = dir(for: m.recordingId).appendingPathComponent(c.file)
        guard FileManager.default.fileExists(atPath: file.path) else { markDone(m.recordingId, c.seq); kick(); return }
        guard var comps = URLComponents(string: m.uploadUrl) else { return }
        let items = [URLQueryItem(name: "action", value: "chunk"), URLQueryItem(name: "rid", value: m.recordingId),
                     URLQueryItem(name: "seq", value: String(c.seq)), URLQueryItem(name: "start_ms", value: String(c.startMs)),
                     URLQueryItem(name: "duration_ms", value: String(c.durationMs))]
        comps.queryItems = items
        guard let url = comps.url else { return }
        var req = URLRequest(url: url)
        req.httpMethod = "PUT"
        req.setValue("audio/aac", forHTTPHeaderField: "Content-Type")
        req.setValue(m.token, forHTTPHeaderField: "x-upload-token")
        let lvl = file.deletingPathExtension().appendingPathExtension("lvl")
        if let l = try? Data(contentsOf: lvl), !l.isEmpty { req.setValue(l.base64EncodedString(), forHTTPHeaderField: "x-levels") }
        busy = true
        beginBackgroundTask()
        session.uploadTask(with: req, fromFile: file) { [weak self] _, resp, err in
            guard let self = self else { return }
            self.q.async {
                self.busy = false
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                if err == nil && (200..<300).contains(code) {
                    self.failures = 0
                    try? FileManager.default.removeItem(at: file)
                    try? FileManager.default.removeItem(at: lvl)
                    self.markDone(m.recordingId, c.seq)
                    let left = self.manifests[m.recordingId]?.chunks.filter { !$0.done }.count ?? 0
                    self.onEvent?("upload", ["recordingId": m.recordingId, "seq": c.seq, "ok": true, "waiting": left])
                } else if code == 401 || code == 403 || code == 404 || code == 410 {
                    // the server will never take it (recording deleted or token wrong): keep the file, stop retrying it
                    self.onEvent?("upload", ["recordingId": m.recordingId, "seq": c.seq, "ok": false, "status": code, "fatal": true])
                    self.parkRecording(m.recordingId)
                } else {
                    self.failures += 1
                    let wait = min(120.0, pow(2.0, Double(min(self.failures, 7))))
                    self.retryAt = Date().addingTimeInterval(wait)
                    self.onEvent?("upload", ["recordingId": m.recordingId, "seq": c.seq, "ok": false, "status": code, "retryIn": wait])
                    self.q.asyncAfter(deadline: .now() + wait) { self.kick() }
                }
                self.kick()
            }
        }.resume()
    }

    private func sendFinish(_ m: Manifest) {
        // every chunk is on the server: send the total so it joins them and makes the full transcript
        guard var comps = URLComponents(string: m.uploadUrl) else { cleanup(m.recordingId); return }
        comps.queryItems = [URLQueryItem(name: "action", value: "finish"), URLQueryItem(name: "rid", value: m.recordingId)]
        guard let url = comps.url else { cleanup(m.recordingId); return }
        var req = URLRequest(url: url); req.httpMethod = "POST"
        req.setValue(m.token, forHTTPHeaderField: "x-upload-token")
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let gaps = m.gapsJson.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) } ?? []
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["total": m.total ?? 0, "duration_ms": m.durationMs ?? 0, "gaps": gaps])
        busy = true
        beginBackgroundTask()
        session.dataTask(with: req) { [weak self] _, resp, err in
            guard let self = self else { return }
            self.q.async {
                self.busy = false
                let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
                if err == nil && (200..<300).contains(code) { self.cleanup(m.recordingId) }
                else if code == 401 || code == 403 || code == 404 || code == 410 { self.parkRecording(m.recordingId) }
                else {
                    self.failures += 1
                    let wait = min(120.0, pow(2.0, Double(min(self.failures, 7))))
                    self.retryAt = Date().addingTimeInterval(wait)
                    self.q.asyncAfter(deadline: .now() + wait) { self.kick() }
                }
                self.kick()
            }
        }.resume()
    }

    private func markDone(_ rid: String, _ seq: Int) {
        guard var m = manifests[rid], let i = m.chunks.firstIndex(where: { $0.seq == seq }) else { return }
        m.chunks[i].done = true
        manifests[rid] = m; save(m)
    }

    private func parkRecording(_ rid: String) {
        guard let m = manifests[rid] else { return }
        manifests.removeValue(forKey: rid)
        let parked = dir(for: rid).appendingPathComponent("manifest.json")
        try? FileManager.default.moveItem(at: parked, to: dir(for: rid).appendingPathComponent("manifest.parked.json"))
        _ = m
    }

    private func cleanup(_ rid: String) {
        manifests.removeValue(forKey: rid)
        try? FileManager.default.removeItem(at: dir(for: rid))
        onEvent?("uploaded", ["recordingId": rid])
    }

    private func save(_ m: Manifest) {
        let d = dir(for: m.recordingId)
        try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
        if let data = try? JSONEncoder().encode(m) {
            try? data.write(to: d.appendingPathComponent("manifest.json"), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
    }

    // Lets uploads finish for a while after the app goes to the background once recording has stopped.
    private func beginBackgroundTask() {
        DispatchQueue.main.async {
            if self.bgTask != .invalid { return }
            self.bgTask = UIApplication.shared.beginBackgroundTask(withName: "WholeHomeCoachUpload") { self.endBackgroundTask() }
        }
    }
    private func endBackgroundTask() {
        DispatchQueue.main.async {
            if self.bgTask == .invalid { return }
            UIApplication.shared.endBackgroundTask(self.bgTask); self.bgTask = .invalid
        }
    }
}
