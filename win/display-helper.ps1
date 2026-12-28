# Copyright 2026 Burns. SPDX-License-Identifier: Apache-2.0
# Talks to Windows about displays. Started by the app; reads one JSON request per line on
# stdin and answers one JSON line on stdout. Nothing is changed unless a "set" request asks.
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public class DisplayInfo {
  public string id, monitorId, path, name;
  public bool primary, hdr, autoColor;
  public int x, y, width, height;
}

public static class Native {
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct MONITORINFOEX { public int cbSize; public RECT rcMonitor, rcWork; public uint dwFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szDevice; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct DISPLAY_DEVICE { public int cb; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString; public int StateFlags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] public struct PHYSICAL_MONITOR { public IntPtr h; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string desc; }
  delegate bool EnumProc(IntPtr h, IntPtr hdc, ref RECT r, IntPtr d);

  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, EnumProc p, IntPtr d);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr h, ref MONITORINFOEX mi);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplayDevices(string dev, uint i, ref DISPLAY_DEVICE dd, uint flags);
  [DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
  [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint flags, ref uint np, byte[] paths, ref uint nm, byte[] modes, IntPtr topology);
  [DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(byte[] packet);
  [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr h, out uint n);
  [DllImport("dxva2.dll", SetLastError = true, CharSet = CharSet.Unicode)] static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr h, uint n, [Out] PHYSICAL_MONITOR[] a);
  [DllImport("dxva2.dll")] static extern bool DestroyPhysicalMonitors(uint n, PHYSICAL_MONITOR[] a);
  [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetVCPFeatureAndVCPFeatureReply(IntPtr h, byte code, IntPtr type, out uint cur, out uint max);
  [DllImport("dxva2.dll", SetLastError = true)] static extern bool SetVCPFeature(IntPtr h, byte code, uint value);
  [DllImport("gdi32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateDC(string drv, string dev, IntPtr o, IntPtr m);
  [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr h);
  [DllImport("gdi32.dll")] static extern bool GetDeviceGammaRamp(IntPtr h, [Out] ushort[] r);
  [DllImport("gdi32.dll")] static extern bool SetDeviceGammaRamp(IntPtr h, [In] ushort[] r);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool InstallColorProfile(string machine, string path);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WcsGetDefaultColorProfile(int scope, string dev, int type, int sub, uint id, uint cb, StringBuilder name);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WcsSetDefaultColorProfile(int scope, string dev, int type, int sub, uint id, string name);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WcsAssociateColorProfileWithDevice(int scope, string name, string dev);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WcsDisassociateColorProfileFromDevice(int scope, string name, string dev);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WcsGetUsePerUserProfiles(string dev, uint cls, out bool use);
  [DllImport("mscms.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool WcsSetUsePerUserProfiles(string dev, uint cls, bool use);
  [DllImport("mscms.dll", SetLastError = true)] static extern bool WcsGetCalibrationManagementState(out bool on);

  const uint MNTR = 0x6d6e7472;
  const int CURRENT_USER = 1, CPT_ICC = 0, CPST_NONE = 4;

  public static void Init() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } }
  static void Check(bool ok, string what) { if (!ok) throw new Exception(what + " (" + new Win32Exception(Marshal.GetLastWin32Error()).Message + ")"); }

  static IntPtr Handle(string id) {
    IntPtr found = IntPtr.Zero;
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr h, IntPtr hdc, ref RECT r, IntPtr d) => {
      var mi = new MONITORINFOEX(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX));
      if (GetMonitorInfo(h, ref mi) && mi.szDevice == id) found = h;
      return true;
    }, IntPtr.Zero);
    if (found == IntPtr.Zero) throw new Exception("That monitor is no longer connected");
    return found;
  }

  static string Text(byte[] b, int at, int chars) { var s = Encoding.Unicode.GetString(b, at, chars * 2); int z = s.IndexOf('\0'); return z < 0 ? s : s.Substring(0, z); }
  static byte[] Ask(int type, int size, byte[] src, int at) {
    var p = new byte[size]; BitConverter.GetBytes(type).CopyTo(p, 0); BitConverter.GetBytes(size).CopyTo(p, 4); Buffer.BlockCopy(src, at, p, 8, 12);
    return DisplayConfigGetDeviceInfo(p) == 0 ? p : null;
  }

  public static List<DisplayInfo> List() {
    var list = new List<DisplayInfo>();
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (IntPtr h, IntPtr hdc, ref RECT r, IntPtr d) => {
      var mi = new MONITORINFOEX(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEX)); GetMonitorInfo(h, ref mi);
      var a = new DISPLAY_DEVICE(); a.cb = Marshal.SizeOf(typeof(DISPLAY_DEVICE)); EnumDisplayDevices(mi.szDevice, 0, ref a, 0);
      var b = new DISPLAY_DEVICE(); b.cb = a.cb; EnumDisplayDevices(mi.szDevice, 0, ref b, 1);
      list.Add(new DisplayInfo { id = mi.szDevice, monitorId = a.DeviceID, path = b.DeviceID, name = a.DeviceString, primary = (mi.dwFlags & 1) != 0,
        x = mi.rcMonitor.L, y = mi.rcMonitor.T, width = mi.rcMonitor.R - mi.rcMonitor.L, height = mi.rcMonitor.B - mi.rcMonitor.T });
      return true;
    }, IntPtr.Zero);
    uint np, nm;
    if (GetDisplayConfigBufferSizes(2, out np, out nm) == 0) {
      var paths = new byte[np * 72]; var modes = new byte[nm * 64];
      if (QueryDisplayConfig(2, ref np, paths, ref nm, modes, IntPtr.Zero) == 0) {
        for (int i = 0; i < np; i++) {
          var src = Ask(1, 84, paths, i * 72); if (src == null) continue;
          var info = list.Find(x => x.id == Text(src, 20, 32)); if (info == null) continue;
          var target = Ask(2, 420, paths, i * 72 + 20); if (target != null && Text(target, 36, 64) != "") info.name = Text(target, 36, 64);
          var color = Ask(9, 32, paths, i * 72 + 20);
          if (color != null) { uint v = BitConverter.ToUInt32(color, 20); info.hdr = (v & 2) != 0 && (v & 4) == 0; info.autoColor = (v & 4) != 0; }
        }
      }
    }
    return list;
  }

  static T WithMonitor<T>(string id, Func<IntPtr, T> f) {
    var h = Handle(id); uint n; Check(GetNumberOfPhysicalMonitorsFromHMONITOR(h, out n), "Windows can't reach the monitor's controls");
    var a = new PHYSICAL_MONITOR[n]; Check(GetPhysicalMonitorsFromHMONITOR(h, n, a), "Windows can't reach the monitor's controls");
    try { return f(a[0].h); } finally { DestroyPhysicalMonitors(n, a); }
  }

  public static Dictionary<string, int> ReadVcp(string id, int[] codes) {
    return WithMonitor(id, h => {
      var o = new Dictionary<string, int>();
      foreach (int c in codes) { uint cur, max; for (int t = 0; t < 2; t++) if (GetVCPFeatureAndVCPFeatureReply(h, (byte)c, IntPtr.Zero, out cur, out max)) { o[c.ToString()] = (int)(cur & 0xffff); break; } }
      return o;
    });
  }
  [DllImport("dxva2.dll", SetLastError = true)] static extern bool GetCapabilitiesStringLength(IntPtr h, out uint length);
  [DllImport("dxva2.dll", SetLastError = true)] static extern bool CapabilitiesRequestAndCapabilitiesReply(IntPtr h, StringBuilder text, uint length);
  /// What the monitor says it accepts, and the highest value of each control. Reads only.
  public static Dictionary<string, object> Probe(string id, int[] codes) {
    return WithMonitor(id, h => {
      var tops = new Dictionary<string, int>(); string caps = null; uint cur, max, n;
      foreach (int c in codes) for (int t = 0; t < 2; t++) if (GetVCPFeatureAndVCPFeatureReply(h, (byte)c, IntPtr.Zero, out cur, out max)) { tops[c.ToString()] = (int)(max & 0xffff); break; }
      if (GetCapabilitiesStringLength(h, out n) && n > 0 && n < 65536) { var sb = new StringBuilder((int)n); if (CapabilitiesRequestAndCapabilitiesReply(h, sb, n)) caps = sb.ToString(); }
      return new Dictionary<string, object> { { "tops", tops }, { "caps", caps } };
    });
  }
  public static bool WriteVcp(string id, int code, int value) {
    return WithMonitor(id, h => { Check(SetVCPFeature(h, (byte)code, (uint)value), "The monitor refused that change"); return true; });
  }

  static T WithDC<T>(string id, Func<IntPtr, T> f) { var dc = CreateDC("DISPLAY", id, IntPtr.Zero, IntPtr.Zero); if (dc == IntPtr.Zero) throw new Exception("Can't open that display"); try { return f(dc); } finally { DeleteDC(dc); } }
  public static int[] GetRamp(string id) { return WithDC(id, dc => { var r = new ushort[768]; Check(GetDeviceGammaRamp(dc, r), "Can't read the graphics card's curves"); return Array.ConvertAll(r, v => (int)v); }); }
  public static bool SetRamp(string id, int[] ramp) {
    if (ramp.Length != 768) throw new Exception("Bad curve length");
    return WithDC(id, dc => {
      if (!SetDeviceGammaRamp(dc, Array.ConvertAll(ramp, v => (ushort)v))) throw new Exception("Windows refused the correction curves. Turn off HDR and Night light, then try again");
      return true;
    });
  }

  public static string DefaultProfile(string dev) {
    bool per; int scope = WcsGetUsePerUserProfiles(dev, MNTR, out per) && per ? CURRENT_USER : 0;
    // Windows reports the effective profile through either scope, so ask both.
    foreach (int s in new[] { scope, 0, 1 }) { var sb = new StringBuilder(260); if (WcsGetDefaultColorProfile(s, dev, CPT_ICC, CPST_NONE, 0, 520, sb) && sb.Length > 0) return sb.ToString(); }
    return null;
  }
  public static bool LoadsAtLogin() { bool on; return WcsGetCalibrationManagementState(out on) && on; }
  public static void Install(string path) { Check(InstallColorProfile(null, path), "Windows would not install the profile"); }
  public static void SetDefault(string dev, string name) {
    Check(WcsSetUsePerUserProfiles(dev, MNTR, true), "Windows would not switch to your own colour settings");
    Check(WcsAssociateColorProfileWithDevice(CURRENT_USER, name, dev), "Windows would not attach the profile to this monitor");
    Check(WcsSetDefaultColorProfile(CURRENT_USER, dev, CPT_ICC, CPST_NONE, 0, name), "Windows would not make the profile the default");
  }
  public static void Detach(string dev, string name) { WcsDisassociateColorProfileFromDevice(CURRENT_USER, name, dev); }
}
'@

function Get-Edid([string]$path) {
  # \\?\DISPLAY#AUS27F5#5&...&UID8449#{guid}  ->  Enum\DISPLAY\AUS27F5\5&...&UID8449
  $p = $path -split '#'
  if ($p.Count -lt 3) { return $null }
  $key = "HKLM:\SYSTEM\CurrentControlSet\Enum\DISPLAY\$($p[1])\$($p[2])\Device Parameters"
  try { return [Convert]::ToBase64String((Get-ItemProperty -LiteralPath $key -Name EDID).EDID) } catch { return $null }
}

function Get-NightLight {
  $k = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\CloudStore\Store\DefaultAccount\Current\default$windows.data.bluelightreduction.bluelightreductionstate\windows.data.bluelightreduction.bluelightreductionstate'
  try { $d = (Get-ItemProperty -LiteralPath $k -Name Data).Data; if ($d.Length -gt 18) { return $d[18] -eq 0x15 } } catch { }
  return $null
}

[Native]::Init()
while ($null -ne ($line = [Console]::In.ReadLine())) {
  if (-not $line.Trim()) { continue }
  $req = $line | ConvertFrom-Json
  $out = @{ n = $req.n }
  try {
    switch ($req.cmd) {
      'list' {
        $out.result = @{
          displays = @([Native]::List() | ForEach-Object {
            @{ id = $_.id; monitorId = $_.monitorId; name = $_.name; primary = $_.primary; hdr = $_.hdr; autoColor = $_.autoColor
               x = $_.x; y = $_.y; width = $_.width; height = $_.height; edid = (Get-Edid $_.path); profile = [Native]::DefaultProfile($_.monitorId) }
          })
          nightLight = Get-NightLight
          otherTools = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^(TruHu|DisplayCAL|flux|calibrilla|ccProfiler|i1Profiler|SpyderX|LightBulb)' } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
          loadsAtLogin = [Native]::LoadsAtLogin()
        }
      }
      'vcpGet' { $out.result = [Native]::ReadVcp($req.id, [int[]]$req.codes) }
      'probe' { $out.result = [Native]::Probe($req.id, [int[]]$req.codes) }
      'vcpSet' { $out.result = [Native]::WriteVcp($req.id, [int]$req.code, [int]$req.value) }
      'rampGet' { $out.result = [Native]::GetRamp($req.id) }
      'rampSet' { $out.result = [Native]::SetRamp($req.id, [int[]]$req.ramp) }
      'install' { [Native]::Install($req.path); [Native]::SetDefault($req.monitorId, (Split-Path $req.path -Leaf)); $out.result = [Native]::DefaultProfile($req.monitorId) }
      'setDefault' { [Native]::SetDefault($req.monitorId, $req.name); $out.result = [Native]::DefaultProfile($req.monitorId) }
      'detach' { [Native]::Detach($req.monitorId, $req.name); $out.result = [Native]::DefaultProfile($req.monitorId) }
      default { throw "Unknown request $($req.cmd)" }
    }
  } catch {
    $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
    $out.error = $e.Message
  }
  [Console]::Out.WriteLine(($out | ConvertTo-Json -Depth 6 -Compress))
  [Console]::Out.Flush()
}
