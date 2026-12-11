import Foundation

struct RpcRequest: Codable {
    let id: String
    let method: String
    let params: [String: String]?
}

struct RpcResponse: Codable {
    let id: String
    let ok: Bool
    let result: String?
    let error: String?
}

@main
struct HarnessMacOSCLI {
    static func main() {
        let encoder = JSONEncoder()
        let decoder = JSONDecoder()

        while let line = readLine() {
            guard let data = line.data(using: .utf8),
                  let req = try? decoder.decode(RpcRequest.self, from: data) else {
                continue
            }

            let resp: RpcResponse
            switch req.method {
            case "ping":
                resp = RpcResponse(id: req.id, ok: true, result: "pong-apple-silicon", error: nil)
            case "ax.focused_tree":
                let tree = AccessibilityController.dumpFocusedAppTree()
                resp = RpcResponse(id: req.id, ok: true, result: tree, error: nil)
            case "cgevent.click":
                let x = Double(req.params?["x"] ?? "0") ?? 0
                let y = Double(req.params?["y"] ?? "0") ?? 0
                AccessibilityController.postClick(x: x, y: y)
                resp = RpcResponse(id: req.id, ok: true, result: "clicked(\(x),\(y))", error: nil)
            case "vm.capabilities":
                let cap = MicroVMController.describeCapabilities()
                resp = RpcResponse(id: req.id, ok: true, result: cap, error: nil)
            case "recorder.status":
                resp = RpcResponse(id: req.id, ok: true, result: InputRecorder.statusJSON(), error: nil)
            default:
                resp = RpcResponse(id: req.id, ok: false, result: nil, error: "Unknown method: \(req.method)")
            }

            if let out = try? encoder.encode(resp), let str = String(data: out, encoding: .utf8) {
                print(str)
                fflush(stdout)
            }
        }
    }
}
