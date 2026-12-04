# Replaces the icon inside a Windows .exe with an .ico file (used to give cobalt.exe the Cobalt logo).
param([Parameter(Mandatory)][string]$Exe, [Parameter(Mandatory)][string]$Icon)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;

public static class CobaltIcon {
  [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
  [DllImport("kernel32", SetLastError = true)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint size);
  [DllImport("kernel32", SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);
  [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr LoadLibraryEx(string file, IntPtr reserved, uint flags);
  [DllImport("kernel32")] static extern bool FreeLibrary(IntPtr h);
  delegate bool NameProc(IntPtr h, IntPtr type, IntPtr name, IntPtr param);
  delegate bool LangProc(IntPtr h, IntPtr type, IntPtr name, ushort lang, IntPtr param);
  [DllImport("kernel32")] static extern bool EnumResourceNames(IntPtr h, IntPtr type, NameProc proc, IntPtr param);
  [DllImport("kernel32")] static extern bool EnumResourceLanguages(IntPtr h, IntPtr type, IntPtr name, LangProc proc, IntPtr param);

  const int RT_ICON = 3, RT_GROUP_ICON = 14;

  class Entry { public string Name; public int Id; public ushort Lang; }

  static List<Entry> Existing(IntPtr module, int type) {
    var found = new List<Entry>();
    EnumResourceNames(module, (IntPtr)type, (h, t, name, p) => {
      bool isId = ((long)name >> 16) == 0;
      string text = isId ? null : Marshal.PtrToStringUni(name);
      int id = isId ? (int)name : 0;
      EnumResourceLanguages(h, t, name, (h2, t2, n2, lang, p2) => { found.Add(new Entry { Name = text, Id = id, Lang = lang }); return true; }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return found;
  }

  static void Write(IntPtr update, int type, Entry e, byte[] data) {
    IntPtr name = e.Name == null ? (IntPtr)e.Id : Marshal.StringToHGlobalUni(e.Name);
    if (!UpdateResource(update, (IntPtr)type, name, e.Lang, data, data == null ? 0u : (uint)data.Length))
      throw new Exception("UpdateResource failed: " + Marshal.GetLastWin32Error());
  }

  public static void Set(string exe, string ico) {
    byte[] file = File.ReadAllBytes(ico);
    int count = BitConverter.ToUInt16(file, 4);
    IntPtr module = LoadLibraryEx(exe, IntPtr.Zero, 0x2 | 0x20);
    if (module == IntPtr.Zero) throw new Exception("Can't open " + exe);
    var oldIcons = Existing(module, RT_ICON);
    var oldGroups = Existing(module, RT_GROUP_ICON);
    FreeLibrary(module);
    ushort lang = oldGroups.Count > 0 ? oldGroups[0].Lang : (ushort)1033;

    IntPtr update = BeginUpdateResource(exe, false);
    if (update == IntPtr.Zero) throw new Exception("BeginUpdateResource failed: " + Marshal.GetLastWin32Error());
    foreach (var e in oldIcons) Write(update, RT_ICON, e, null);
    foreach (var e in oldGroups) Write(update, RT_GROUP_ICON, e, null);

    var group = new MemoryStream();
    var w = new BinaryWriter(group);
    w.Write((ushort)0); w.Write((ushort)1); w.Write((ushort)count);
    for (int i = 0; i < count; i++) {
      int at = 6 + i * 16;
      int size = BitConverter.ToInt32(file, at + 8), offset = BitConverter.ToInt32(file, at + 12);
      byte[] image = new byte[size];
      Array.Copy(file, offset, image, 0, size);
      Write(update, RT_ICON, new Entry { Id = i + 1, Lang = lang }, image);
      w.Write(file, at, 12); // width, height, colours, reserved, planes, bit count, size
      w.Write((ushort)(i + 1));
    }
    Write(update, RT_GROUP_ICON, new Entry { Id = 1, Lang = lang }, group.ToArray());
    if (!EndUpdateResource(update, false)) throw new Exception("EndUpdateResource failed: " + Marshal.GetLastWin32Error());
  }
}
'@

[CobaltIcon]::Set((Resolve-Path $Exe).Path, (Resolve-Path $Icon).Path)
Write-Host "icon set on $Exe"
