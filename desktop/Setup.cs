using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Windows.Forms;

public static class Setup {
    const string Manifest = "CompanyWatch.files";
    const string Launcher = "CompanyWatch.exe";

    // Windows can briefly retain a handle to a file in a stopped installation.
    // Never replace an existing destination or retry the whole setup operation.
    public static void MoveInstallDirectory(string source, string destination) {
        for (int attempt = 0; ; attempt++) {
            try {
                Directory.Move(source, destination);
                return;
            } catch (Exception error) {
                int code = error.HResult & 0xffff;
                if (!(error is IOException || error is UnauthorizedAccessException) ||
                    (code != 5 && code != 32 && code != 33) || attempt >= 12 ||
                    !Directory.Exists(source) || Directory.Exists(destination) || File.Exists(destination))
                    throw;
                System.Threading.Thread.Sleep(250);
            }
        }
    }

    // Walk actual children, never follow links or delete an unlisted user file.
    static void Inspect(string dir, HashSet<string> files, List<string> paths) {
        if ((File.GetAttributes(dir) & FileAttributes.ReparsePoint) != 0)
            throw new IOException("Move folder links out of " + dir);
        foreach (string file in Directory.GetFiles(dir)) {
            if (!files.Contains(file)) throw new IOException("Move this extra file elsewhere first:\n" + file);
            paths.Add(file);
        }
        foreach (string child in Directory.GetDirectories(dir)) Inspect(child, files, paths);
        paths.Add(dir);
    }

    static void Clean(string dir, bool dryRun = false) {
        if (!Directory.Exists(dir)) return;
        string manifest = Path.Combine(dir, Manifest);
        if (!File.Exists(manifest)) {
            if (Directory.EnumerateFileSystemEntries(dir).Any())
                throw new IOException("Unrecognized installation. Preserve this folder and move it aside:\n" + dir);
            if (!dryRun) Directory.Delete(dir);
            return;
        }
        var files = new HashSet<string>(File.ReadLines(manifest).Select(name => Path.Combine(dir, name)));
        files.Add(manifest);
        var paths = new List<string>();
        Inspect(dir, files, paths);
        if (dryRun) return;
        foreach (string item in paths) {
            if (item == dir || item == manifest) continue;
            if (Directory.Exists(item)) Directory.Delete(item);
            else File.Delete(item);
        }
        File.Delete(manifest);
        Directory.Delete(dir);
    }

    public static void Change(string app, string shortcut, bool remove) {
        string stage = app + ".installing", old = app + ".previous";
        string target = Path.Combine(app, Launcher);
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
        dynamic link = shell.CreateShortcut(shortcut);
        if (File.Exists(shortcut) && !String.Equals((string)link.TargetPath, target, StringComparison.OrdinalIgnoreCase))
            throw new IOException("A different shortcut uses this name. Rename it first:\n" + shortcut);

        Clean(stage);
        if (Directory.Exists(old) && !Directory.Exists(app)) MoveInstallDirectory(old, app);
        Clean(old);
        Clean(app, true);
        if (remove) {
            if (Directory.Exists(app)) MoveInstallDirectory(app, old);
            File.Delete(shortcut);
            Clean(old);
            return;
        }

        // Extract completely before replacing a working version. Rerunning setup
        // after an interruption recovers the previous folder or finishes cleanup.
        Directory.CreateDirectory(stage);
        using (var input = typeof(Setup).Assembly.GetManifestResourceStream("payload"))
        using (var zip = new ZipArchive(input)) {
            File.WriteAllLines(Path.Combine(stage, Manifest),
                zip.Entries.Select(entry => entry.FullName.Replace('/', '\\')));
            zip.ExtractToDirectory(stage);
        }
        if (Directory.Exists(app)) MoveInstallDirectory(app, old);
        try {
            MoveInstallDirectory(stage, app);
        } catch {
            if (Directory.Exists(old)) MoveInstallDirectory(old, app);
            throw;
        }
        link.TargetPath = target;
        link.WorkingDirectory = app;
        link.Save();
        Clean(old);
    }

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        using (var guard = DesktopGuard.Acquire()) {
            if (guard == null) return;
            string app = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                      "Programs", "Company Watch");
            string shortcut = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                                           "Company Watch.lnk");
            bool existing = Directory.Exists(app) || Directory.Exists(app + ".previous");
            string title = "Company Watch setup";
            bool remove = false;
            if (existing) {
                var answer = MessageBox.Show(
                    "Close your workspace and keep a backup before updating.\n\n" +
                    "Yes    Update or repair\nNo      Remove the app\nCancel    Leave everything as it is\n\n" +
                    "All workspaces and backups stay on this computer.", title, MessageBoxButtons.YesNoCancel);
                if (answer == DialogResult.Cancel) return;
                remove = answer == DialogResult.No;
            }
            if (MessageBox.Show(remove ? "Remove the app and Start menu shortcut? Keep all personal data." :
                "Install for this account and add a Start menu shortcut?\n\n" + app, title,
                MessageBoxButtons.OKCancel) != DialogResult.OK) return;
            try {
                Cursor.Current = Cursors.WaitCursor;
                Change(app, shortcut, remove);
            } catch (Exception e) {
                MessageBox.Show(e.Message + "\n\nClose Company Watch and run setup again to recover.", title);
                return;
            } finally {
                Cursor.Current = Cursors.Default;
            }
            if (remove) MessageBox.Show("App removed. Your private folders are unchanged.", title);
            else MessageBox.Show("Open Company Watch from Start. Keep this setup file for repair or removal.", title);
        }
    }
}
