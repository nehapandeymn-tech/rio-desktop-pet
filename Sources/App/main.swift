// Rio's Mac shell. It owns the transparent window, the menu bar item, click-through,
// and the one thing a web page cannot do: move another app's window (only after the owner opts in).
import Cocoa
import WebKit
import ServiceManagement

final class ClickWebView: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }   // first click reaches Rio without activating us
}
final class Panel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    var panel: Panel!, web: ClickWebView!, status: NSStatusItem!
    var rects: [CGRect] = [], capturing = false, ready = false
    var timer: Timer?, windowTimer: Timer?
    let d = UserDefaults.standard
    // a borrowed window
    var axWindow: AXUIElement?, origin: CGPoint = .zero, lastSet: CGPoint = .zero, holding = false

    var screen: NSScreen { NSScreen.screens.first ?? NSScreen.main! }
    var size: Int { let v = d.integer(forKey: "size"); return v == 0 ? 150 : v }
    var mischief: Bool { d.object(forKey: "mischief") == nil ? true : d.bool(forKey: "mischief") }
    var realTug: Bool { d.bool(forKey: "realTug") }
    var reduced: Bool { d.bool(forKey: "reduced") }
    var paused = false, hiddenRio = false

    func applicationDidFinishLaunching(_ n: Notification) {
        NSApp.setActivationPolicy(.accessory)
        let conf = WKWebViewConfiguration(); conf.userContentController.add(self, name: "rio")
        panel = Panel(contentRect: screen.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.isOpaque = false; panel.backgroundColor = .clear; panel.hasShadow = false; panel.level = .floating
        panel.collectionBehavior = [.canJoinAllSpaces, .stationary, .fullScreenAuxiliary, .ignoresCycle]
        panel.ignoresMouseEvents = true; panel.hidesOnDeactivate = false; panel.isFloatingPanel = true
        web = ClickWebView(frame: panel.contentView!.bounds, configuration: conf)
        web.autoresizingMask = [.width, .height]; web.setValue(false, forKey: "drawsBackground"); web.navigationDelegate = self
        panel.contentView!.addSubview(web)
        let dir = Bundle.main.resourceURL!.appendingPathComponent("web")
        web.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        panel.orderFrontRegardless()
        buildMenu()
        timer = Timer.scheduledTimer(withTimeInterval: 1.0 / 60, repeats: true) { [weak self] _ in self?.trackPointer() }
        windowTimer = Timer.scheduledTimer(withTimeInterval: 4, repeats: true) { [weak self] _ in self?.reportWindows() }
        if let out = ProcessInfo.processInfo.environment["RIO_SNAPSHOT"] {      // for checking a build: saves what Rio drew, and where clicks land
            DispatchQueue.main.asyncAfter(deadline: .now() + 7) { [weak self] in
                guard let self = self else { return }
                self.web.takeSnapshot(with: nil) { img, _ in
                    if let t = img?.tiffRepresentation, let rep = NSBitmapImageRep(data: t), let png = rep.representation(using: .png, properties: [:]) { try? png.write(to: URL(fileURLWithPath: out)) }
                    let info = "ready=\(self.ready) frame=\(self.panel.frame) visible=\(self.screen.visibleFrame) rects=\(self.rects) clickThrough=\(self.panel.ignoresMouseEvents) trustedAX=\(AXIsProcessTrusted()) windows=\(self.candidates(mouth: Double(self.size) * 0.83, room: Double(self.size) * 2.6).map { $0.frame })"
                    try? info.write(toFile: out + ".txt", atomically: true, encoding: .utf8)
                }
            }
        }
        let nc = NotificationCenter.default, ws = NSWorkspace.shared.notificationCenter, dn = DistributedNotificationCenter.default()
        nc.addObserver(self, selector: #selector(screensChanged), name: NSApplication.didChangeScreenParametersNotification, object: nil)
        for name in [NSWorkspace.willSleepNotification, NSWorkspace.screensDidSleepNotification] { ws.addObserver(self, selector: #selector(systemAway), name: name, object: nil) }
        for name in [NSWorkspace.didWakeNotification, NSWorkspace.screensDidWakeNotification] { ws.addObserver(self, selector: #selector(systemBack), name: name, object: nil) }
        ws.addObserver(self, selector: #selector(screensChanged), name: NSWorkspace.activeSpaceDidChangeNotification, object: nil)
        dn.addObserver(self, selector: #selector(systemAway), name: NSNotification.Name("com.apple.screenIsLocked"), object: nil)
        dn.addObserver(self, selector: #selector(systemBack), name: NSNotification.Name("com.apple.screenIsUnlocked"), object: nil)
    }
    func applicationWillTerminate(_ n: Notification) { restoreWindow() }

    // MARK: talking to the page
    func js(_ s: String) { guard ready else { return }; web.evaluateJavaScript(s, completionHandler: nil) }
    func boundsJSON() -> String {
        let f = screen.frame, v = screen.visibleFrame
        let ground = f.height - (v.minY - f.minY), left = v.minX - f.minX
        return "ground:\(Int(ground)),left:\(Int(left)),right:\(Int(left + v.width))"
    }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let b = m.body as? [String: Any], let type = b["type"] as? String else { return }
        switch type {
        case "ready":
            ready = true
            let x = d.object(forKey: "x") == nil ? "null" : String(d.double(forKey: "x"))
            js("Rio.init({native:true,size:\(size),x:\(x),reduced:\(reduced),mischief:\(mischief),\(boundsJSON())})")
            reportWindows()
        case "hit":
            rects = ((b["rects"] as? [[Double]]) ?? []).filter { $0.count == 4 }.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
        case "capture": capturing = (b["on"] as? Bool) ?? false
        case "menu":
            let m = NSMenu(); m.autoenablesItems = false
            func add(_ t: String, _ sel: Selector, _ rep: String? = nil) { let i = NSMenuItem(title: t, action: sel, keyEquivalent: ""); i.target = self; i.representedObject = rep; m.addItem(i) }
            add("Pat", #selector(petRio)); add("Throw the ball", #selector(throwBall)); add("Pick up and move", #selector(moveRio)); m.addItem(.separator())
            add("Goofy smile", #selector(emote(_:)), "goofy"); add("Ask for a walk", #selector(emote(_:)), "leash"); add("Chase a butterfly", #selector(emote(_:)), "butterfly"); add("Destroy a pillow", #selector(emote(_:)), "pillow"); add("Steal a window", #selector(emote(_:)), "steal")
            m.addItem(.separator()); add("Stretch", #selector(emote(_:)), "stretch"); add("Stand", #selector(emote(_:)), "stand"); add("Lie down", #selector(emote(_:)), "lie"); add("Nap", #selector(nap))
            m.popUp(positioning: nil, at: NSEvent.mouseLocation, in: nil)
        case "save": if let x = b["x"] as? Double { d.set(x, forKey: "x") }
        case "window.pick": pickWindow(mouth: (b["mouth"] as? Double) ?? 130, room: (b["room"] as? Double) ?? 220)
        case "window.move": moveWindow(dx: (b["dx"] as? Double) ?? 0)
        case "window.hold": holding = true
        case "window.release": if (b["restore"] as? Bool) ?? true { restoreWindow() } else { axWindow = nil; holding = false }
        default: break
        }
    }
    // Clicks reach Rio and his ball. Everywhere else they fall through to whatever is underneath.
    func trackPointer() {
        guard panel.isVisible else { return }
        if capturing { if panel.ignoresMouseEvents { panel.ignoresMouseEvents = false }; return }
        let p = NSEvent.mouseLocation, f = panel.frame
        let pt = CGPoint(x: p.x - f.minX, y: f.maxY - p.y)
        let over = !hiddenRio && !paused && rects.contains { $0.contains(pt) }
        if panel.ignoresMouseEvents == over { panel.ignoresMouseEvents = !over }
    }
    @objc func screensChanged() { panel.setFrame(screen.frame, display: true); js("Rio.bounds({\(boundsJSON())})") }
    @objc func systemAway() { restoreWindow(); js("Rio.cmd('pause',true)") }
    @objc func systemBack() { if !paused { js("Rio.cmd('pause',false)") } }

    // MARK: other apps' windows
    struct Candidate { let pid: pid_t; let frame: CGRect }
    func candidates(mouth: Double, room: Double) -> [Candidate] {
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return [] }
        let f = screen.frame, v = screen.visibleFrame, me = getpid()
        let ground = f.height - (v.minY - f.minY), mouthY = ground - mouth
        var out: [Candidate] = []
        for w in list {
            guard (w[kCGWindowLayer as String] as? Int) == 0, let pid = w[kCGWindowOwnerPID as String] as? pid_t, pid != me,
                  let bd = w[kCGWindowBounds as String] as? [String: CGFloat], (w[kCGWindowAlpha as String] as? Double ?? 1) > 0.1 else { continue }
            let r = CGRect(x: bd["X"] ?? 0, y: bd["Y"] ?? 0, width: bd["Width"] ?? 0, height: bd["Height"] ?? 0)
            if r.width < 320 || r.height < 200 { continue }
            if r.width >= v.width - 8 || r.height >= f.height - 4 { continue }                    // maximised or full screen: leave it alone
            if r.minX < f.minX || r.maxX > f.maxX { continue }
            if !(r.minY + 30 < mouthY && r.maxY > mouthY + 8) { continue }                       // his muzzle has to reach the edge
            let roomRight = Double(v.maxX - r.maxX), roomLeft = Double(r.minX - v.minX)
            if max(roomRight, roomLeft) < room { continue }
            out.append(Candidate(pid: pid, frame: r))
        }
        return out
    }
    func reportWindows() { guard mischief, !paused, !hiddenRio else { js("Rio.windows(0)"); return }; js("Rio.windows(\(candidates(mouth: Double(size) * 0.83, room: Double(size) * 2.6).count))") }
    func pickWindow(mouth: Double, room: Double) {
        axWindow = nil; holding = false
        guard mischief, let c = candidates(mouth: mouth, room: room).first else { js("Rio.windowReply({ok:false})"); return }
        var movable = false
        if realTug && AXIsProcessTrusted() {
            let app = AXUIElementCreateApplication(c.pid); var value: CFTypeRef?
            if AXUIElementCopyAttributeValue(app, kAXWindowsAttribute as CFString, &value) == .success, let wins = value as? [AXUIElement] {
                for w in wins {
                    guard let p = axPosition(w), abs(p.x - c.frame.minX) < 3, abs(p.y - c.frame.minY) < 3 else { continue }
                    var settable: DarwinBoolean = false
                    AXUIElementIsAttributeSettable(w, kAXPositionAttribute as CFString, &settable)
                    var fs: CFTypeRef?; AXUIElementCopyAttributeValue(w, "AXFullScreen" as CFString, &fs)
                    if settable.boolValue && (fs as? Bool) != true { axWindow = w; origin = p; lastSet = p; movable = true }
                    break
                }
            }
        }
        let r = c.frame
        js("Rio.windowReply({ok:true,movable:\(movable),x:\(Int(r.minX)),y:\(Int(r.minY)),w:\(Int(r.width)),h:\(Int(r.height))})")
    }
    func axPosition(_ w: AXUIElement) -> CGPoint? {
        var v: CFTypeRef?; guard AXUIElementCopyAttributeValue(w, kAXPositionAttribute as CFString, &v) == .success, let val = v else { return nil }
        var p = CGPoint.zero; return AXValueGetValue(val as! AXValue, .cgPoint, &p) ? p : nil
    }
    func setAX(_ w: AXUIElement, _ p: CGPoint) { var q = p; if let v = AXValueCreate(.cgPoint, &q) { AXUIElementSetAttributeValue(w, kAXPositionAttribute as CFString, v) } }
    func moveWindow(dx: Double) {
        guard let w = axWindow else { return }
        guard let now = axPosition(w) else { axWindow = nil; js("Rio.windowLost()"); return }                // it closed
        if abs(now.x - lastSet.x) > 4 || abs(now.y - lastSet.y) > 4 { axWindow = nil; holding = false; js("Rio.windowLost()"); return }   // the person took it back: let go
        let p = CGPoint(x: origin.x + dx, y: origin.y); setAX(w, p); lastSet = axPosition(w) ?? p
    }
    func restoreWindow() {
        guard let w = axWindow else { return }
        if let now = axPosition(w), abs(now.x - lastSet.x) <= 4, abs(now.y - lastSet.y) <= 4 { setAX(w, origin) }     // only if it is still where Rio left it
        axWindow = nil; holding = false
    }

    // MARK: menu bar
    func buildMenu() {
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        status.button?.image = NSImage(systemSymbolName: "pawprint.fill", accessibilityDescription: "Rio")
        let m = NSMenu(); m.autoenablesItems = false
        func add(_ title: String, _ sel: Selector, _ tag: Int = 0, to menu: NSMenu? = nil, on: Bool = false, rep: String? = nil) { let i = NSMenuItem(title: title, action: sel, keyEquivalent: ""); i.target = self; i.tag = tag; i.state = on ? .on : .off; i.representedObject = rep; (menu ?? m).addItem(i) }
        add("Throw the ball", #selector(throwBall)); add("Pet Rio", #selector(petRio)); add("Nap", #selector(nap)); add("Move Rio (click to put him down)", #selector(moveRio))
        let em = NSMenu(); for (t, v) in [("Goofy smile", "goofy"), ("Ask for a walk", "leash"), ("Chase a butterfly", "butterfly"), ("Tear a pillow", "pillow"), ("Stretch", "stretch"), ("Borrow a window", "steal")] { add(t, #selector(emote(_:)), 0, to: em, rep: v) }
        let ei = NSMenuItem(title: "Do something", action: nil, keyEquivalent: ""); ei.submenu = em; m.addItem(ei)
        let sm = NSMenu(); for (t, v) in [("Small", 110), ("Medium", 150), ("Large", 192)] { add(t, #selector(setSize(_:)), v, to: sm, on: size == v) }
        let si = NSMenuItem(title: "Size", action: nil, keyEquivalent: ""); si.submenu = sm; m.addItem(si)
        m.addItem(.separator())
        add("Pause", #selector(togglePause), 0, on: paused); add("Hide Rio", #selector(toggleHide), 0, on: hiddenRio); add("Reduced motion", #selector(toggleReduced), 0, on: reduced)
        m.addItem(.separator())
        add("Window mischief", #selector(toggleMischief), 0, on: mischief)
        add(realTug && AXIsProcessTrusted() ? "Rio can drag windows" : "Let Rio really drag windows…", #selector(toggleRealTug), 0, on: realTug && AXIsProcessTrusted())
        if #available(macOS 13.0, *) { add("Open at login", #selector(toggleLogin), 0, on: SMAppService.mainApp.status == .enabled) }
        m.addItem(.separator()); add("Quit Rio", #selector(quit))
        status.menu = m
    }
    @objc func throwBall() { js("Rio.cmd('throw')") }
    @objc func petRio() { js("Rio.cmd('pet')") }
    @objc func moveRio() { js("Rio.cmd('move')") }
    @objc func nap() { js("Rio.cmd('rest')") }
    @objc func emote(_ s: NSMenuItem) { if let v = s.representedObject as? String { if v == "steal" { reportWindows() }; js("Rio.cmd('emote','\(v)')") } }
    @objc func setSize(_ s: NSMenuItem) { d.set(s.tag, forKey: "size"); js("Rio.cmd('size',\(s.tag))"); buildMenu() }
    @objc func togglePause() { paused.toggle(); if paused { restoreWindow() }; js("Rio.cmd('pause',\(paused))"); buildMenu() }
    @objc func toggleHide() { hiddenRio.toggle(); if hiddenRio { restoreWindow(); panel.ignoresMouseEvents = true }; js("Rio.cmd('hide',\(hiddenRio))"); buildMenu() }
    @objc func toggleReduced() { d.set(!reduced, forKey: "reduced"); js("Rio.cmd('reduced',\(reduced))"); buildMenu() }
    @objc func toggleMischief() { d.set(!mischief, forKey: "mischief"); if !mischief { restoreWindow() }; js("Rio.cmd('mischief',\(mischief))"); reportWindows(); buildMenu() }
    @objc func toggleRealTug() {
        if realTug && AXIsProcessTrusted() { d.set(false, forKey: "realTug"); restoreWindow() }
        else { d.set(true, forKey: "realTug"); if !AXIsProcessTrusted() { let o = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary; _ = AXIsProcessTrustedWithOptions(o) } }   // macOS asks, once, here
        buildMenu()
    }
    @objc func toggleLogin() { if #available(macOS 13.0, *) { let s = SMAppService.mainApp; try? (s.status == .enabled ? s.unregister() : s.register()); buildMenu() } }
    @objc func quit() { restoreWindow(); NSApp.terminate(nil) }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.run()
