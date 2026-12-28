// Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
// Lists displays, sets or resets a display's ColorSync profile, and reads or drives gamma tables.
import AppKit
import ColorSync
import CoreGraphics
import Foundation

func fail(_ message: String) -> Never {
    FileHandle.standardError.write((message + "\n").data(using: .utf8)!)
    exit(1)
}

func output(_ value: Any) {
    FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed]))
}

func uuid(_ id: CGDirectDisplayID) -> CFUUID {
    guard let u = CGDisplayCreateUUIDFromDisplayID(id)?.takeRetainedValue() else { fail("That display is no longer connected") }
    return u
}

func displays() -> [CGDirectDisplayID] {
    var count: UInt32 = 0
    CGGetActiveDisplayList(0, nil, &count)
    var ids = [CGDirectDisplayID](repeating: 0, count: Int(count))
    CGGetActiveDisplayList(count, &ids, &count)
    return ids
}

func display(_ key: String) -> CGDirectDisplayID {
    guard let id = displays().first(where: { CFUUIDCreateString(nil, uuid($0)) as String == key }) else { fail("That display is no longer connected") }
    return id
}

/// Path of a custom profile set for this display, if any.
func customProfile(_ id: CGDirectDisplayID) -> String? {
    let deviceClass = kColorSyncDisplayDeviceClass.takeUnretainedValue()
    guard let info = ColorSyncDeviceCopyDeviceInfo(deviceClass, uuid(id))?.takeRetainedValue() as? [String: Any],
          let custom = info[kColorSyncCustomProfiles.takeUnretainedValue() as String] as? [String: Any] else { return nil }
    return custom.values.compactMap { ($0 as? URL)?.path }.first
}

func setProfile(_ id: CGDirectDisplayID, _ value: CFTypeRef) {
    let profile = [kColorSyncDeviceDefaultProfileID.takeUnretainedValue() as String: value] as CFDictionary
    if !ColorSyncDeviceSetCustomProfiles(kColorSyncDisplayDeviceClass.takeUnretainedValue(), uuid(id), profile) {
        fail("macOS would not change the display profile")
    }
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "list":
    var names: [CGDirectDisplayID: String] = [:]
    for screen in NSScreen.screens {
        if let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber { names[number.uint32Value] = screen.localizedName }
    }
    output(displays().map { id -> [String: Any] in
        let bounds = CGDisplayBounds(id)
        return ["id": CFUUIDCreateString(nil, uuid(id)) as String, "name": names[id] ?? "Display", "primary": CGDisplayIsMain(id) != 0,
                "x": bounds.origin.x, "y": bounds.origin.y, "width": bounds.width, "height": bounds.height,
                "profile": customProfile(id) as Any? ?? NSNull()]
    })
case "profile-set":
    setProfile(display(args[2]), URL(fileURLWithPath: args[3]) as CFURL)
    output(true)
case "profile-reset":
    setProfile(display(args[2]), kCFNull)
    output(true)
case "ramp-get":
    var r = [CGGammaValue](repeating: 0, count: 256), g = r, b = r
    var count: UInt32 = 0
    CGGetDisplayTransferByTable(display(args[2]), 256, &r, &g, &b, &count)
    output((r + g + b).map { Int(($0 * 65535).rounded()) })
case "ramp-live":
    // macOS drops these curves when this process exits, so stay alive while the app runs.
    while let line = readLine() {
        guard let data = line.data(using: .utf8),
              let request = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let key = request["id"] as? String, let ramp = request["ramp"] as? [Double], ramp.count == 768 else { continue }
        let t = ramp.map { CGGammaValue($0) }
        CGSetDisplayTransferByTable(display(key), 256, Array(t[0..<256]), Array(t[256..<512]), Array(t[512..<768]))
    }
    CGDisplayRestoreColorSyncSettings()
default:
    fail("Unknown command")
}
