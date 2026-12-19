using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

public sealed class Launcher : Form {
    readonly string settings;
    readonly bool autoOpen;
    readonly TextBox folder = new TextBox { ReadOnly = true, AccessibleName = "Selected workspace", Name = "folder" };
    readonly Label status = new Label { Name = "status" };
    readonly Button start, choose, backup, restore, reopen, copy, stop, reconcile;
    Process child;
    string address;
    bool closing;

    [STAThread]
    static void Main() {
        Application.EnableVisualStyles();
        using (var guard = DesktopGuard.Acquire()) {
            if (guard == null) return;
            Application.Run(new Launcher(Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Company Watch"), true));
        }
    }

    T Place<T>(T control, int x, int y, int width, int height) where T : Control {
        control.SetBounds(x, y, width, height);
        Controls.Add(control);
        return control;
    }

    Button Action(string name, string title, int x, int y, int width, EventHandler click) {
        var button = Place(new Button { Text = title, Name = name }, x, y, width, 38);
        button.Click += click;
        return button;
    }

    public Launcher(string data, bool openBrowser) {
        settings = Path.Combine(data, "last-folder.txt");
        autoOpen = openBrowser;
        Font = new Font("Segoe UI", 10);
        AutoScaleMode = AutoScaleMode.Font;
        Text = "Company Watch";
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedSingle;
        MaximizeBox = false;
        ClientSize = new Size(578, 394);
        BackColor = Color.White;
        ForeColor = Color.FromArgb(25, 52, 49);
        Place(new Label { Text = "Your private workspace", Font = new Font(Font.FontFamily, 16, FontStyle.Bold) },
              22, 17, 344, 36);
        Action("guide", "First inquiry &guide", 373, 12, 181, (s,e) => OpenGuide());
        Place(new Label { Text = "Choose an empty folder to start fresh or reopen an existing workspace." },
              24, 60, 536, 27);
        Place(folder, 25, 90, 528, 28);
        start = Action("start", "&Start workspace", 24, 129, 164, (s,e) => Run("--desktop", folder.Text, null));
        start.BackColor = Color.FromArgb(22, 93, 74);
        start.ForeColor = Color.White;
        start.FlatStyle = FlatStyle.Flat;
        choose = Action("choose", "&Choose folder...", 197, 129, 167, (s,e) => {
            var path = Pick("Choose a private empty folder or an existing workspace.");
            if (path == null) return;
            folder.Text = path;
            RefreshButtons();
            status.Text = RecoveryPending() ? "Research only. Reconcile with your original before contact review." :
                "Ready to start. Check your folder above.";
        });
        stop = Action("stop", "S&top workspace", 373, 129, 181, (s,e) => Stop());
        Place(status, 24, 182, 530, 52);
        reopen = Action("reopen", "&Open browser", 24, 238, 164, (s,e) => OpenBrowser());
        copy = Action("copy", "Cop&y session code", 197, 238, 167, (s,e) => {
            try {
                Clipboard.SetText(File.ReadAllText(Path.Combine(folder.Text, "private-session.txt")));
                status.Text = "Code copied. Paste it only in Company Watch. It changes at each start.\n" + address;
            } catch {
                status.Text = "Copy failed. Retry or open private-session.txt in your workspace.";
            }
        });
        Place(new Label { Text = "Keep this window open\nwhile using the app." }, 377, 236, 180, 48);
        backup = Action("backup", "&Back up...", 24, 297, 164, (s,e) => {
            var parent = Pick("Choose where to create a private backup folder, outside the workspace.");
            if (parent != null) Run("backup", folder.Text, parent);
        });
        restore = Action("restore", "&Restore backup...", 197, 297, 167, (s,e) => {
            var from = Pick("Select a Backup folder made by Company Watch.");
            if (from == null) return;
            var parent = Pick("Choose where to create a new restored workspace.");
            if (parent != null) Run("preview", from, parent);
        });
        reconcile = Action("reconcile", "Reco&ncile...", 373, 297, 181, (s,e) => {
            var original = Pick("Select the stopped original workspace with the latest contact restrictions.");
            if (original == null) return;
            if (MessageBox.Show(this, "Import contact restrictions from:\n" + original +
                "\n\nConfirm you checked newer messages, opt-outs and bounces and recorded them in the original. " +
                "Retire the original after this switch. Changed routes will stay on hold.",
                "Reconcile restored workspace", MessageBoxButtons.OKCancel, MessageBoxIcon.Warning,
                MessageBoxDefaultButton.Button2) == DialogResult.OK) Run("reconcile", folder.Text, original);
        });
        Place(new Label { Text = "Stop before copying. Use a private local drive. Files are unencrypted." },
              24, 348, 536, 36);
        try {
            Directory.CreateDirectory(data);
            if (File.Exists(settings)) {
                folder.Text = File.ReadAllText(settings);
                if (!File.Exists(Path.Combine(folder.Text, "config.json")))
                    throw new IOException();
            } else folder.Text = Directory.CreateDirectory(Path.Combine(data, "Workspace")).FullName;
            status.Text = RecoveryPending() ? "Research only. Reconcile with your original before contact review." :
                "Start to open Company Watch in your browser. Practice is available there.";
        } catch {
            folder.Text = "";
            status.Text = "Saved workspace unavailable. Choose a folder or restore a backup.";
        }
        RefreshButtons();
        FormClosing += (s,e) => {
            if (child == null) return;
            e.Cancel = true;
            closing = true;
            if (address != null) Stop();
        };
    }

    string Pick(string help) {
        using (var picker = new FolderBrowserDialog { Description = help }) {
            return picker.ShowDialog(this) == DialogResult.OK ? picker.SelectedPath : null;
        }
    }

    bool RecoveryPending() {
        return folder.Text.Length > 0 && File.Exists(Path.Combine(folder.Text, "restore-pending.json"));
    }

    // Read the embedded guide independently of the selected workspace.
    void OpenGuide() {
        foreach (var open in OwnedForms) {
            if (open.Name == "guide") { open.Activate(); return; }
        }
        var guide = new Form {
            Name = "guide", Text = "First inquiry guide", Font = Font,
            Size = new Size(600, 520), StartPosition = FormStartPosition.CenterParent,
            Opacity = Opacity, ShowInTaskbar = ShowInTaskbar
        };
        using (var file = typeof(Launcher).Assembly.GetManifestResourceStream("guide.txt"))
        using (var reader = new StreamReader(file)) {
            var text = new TextBox {
                Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Vertical,
                BackColor = Color.White, AccessibleName = "First inquiry guide",
                Dock = DockStyle.Fill,
                Text = reader.ReadToEnd().Replace("\r\n", "\n").Replace("\n", "\r\n")
            };
            text.Select(0, 0);
            guide.Controls.Add(text);
        }
        guide.Show(this);
    }

    void RefreshButtons() {
        choose.Enabled = restore.Enabled = child == null;
        start.Enabled = child == null && folder.Text.Length > 0;
        backup.Enabled = start.Enabled && !RecoveryPending();
        reconcile.Enabled = start.Enabled && RecoveryPending();
        start.BackColor = start.Enabled ? Color.FromArgb(22, 93, 74) : SystemColors.Control;
        stop.Enabled = reopen.Enabled = copy.Enabled = address != null;
    }

    void OpenBrowser() {
        try { Process.Start(address); }
        catch { status.Text = "Open this address in your browser:\n" + address; }
    }

    void Stop() {
        address = null;
        RefreshButtons();
        status.Text = "Finishing work and closing the database...";
        child.StandardInput.Close();
    }

    public async void Run(string action, string source, string destination) {
        if (child != null) return;
        bool serving = action == "--desktop";
        var app = Path.GetDirectoryName(typeof(Launcher).Assembly.Location);
        var info = new ProcessStartInfo(Path.Combine(app, "node.exe"), "desktop/workspace.mjs " + action) {
            WorkingDirectory = app, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8
        };
        info.EnvironmentVariables.Remove("NODE_OPTIONS");
        info.EnvironmentVariables.Remove("NODE_PATH");
        info.EnvironmentVariables["WATCH_HOME"] = source;
        info.EnvironmentVariables["WATCH_DESTINATION"] = destination ?? "";
        status.Text = serving ? "Opening workspace..." : "Checking private files. Please wait...";
        try {
            child = Process.Start(info);
            RefreshButtons();
            var errors = child.StandardError.ReadToEndAsync();
            var message = await child.StandardOutput.ReadLineAsync();
            bool ready = message != null && Regex.IsMatch(message, @"^Private workspace at http://127\.0\.0\.1:\d+$");
            if (serving && ready) {
                address = message.Split(' ')[3];
                status.Text = "Running at " + address + (RecoveryPending() ?
                    "\nResearch only. Stop and reconcile before contact review." :
                    "\nUse Copy session code for your profile and writing.");
                try { File.WriteAllText(settings, folder.Text); }
                catch { status.Text = "Running at " + address + "\nChoose this folder again next time."; }
                RefreshButtons();
                if (closing) Stop();
                else if (autoOpen) OpenBrowser();
            } else child.StandardInput.Close();

            var active = child;
            await Task.Run(() => active.WaitForExit());
            string error = await errors;
            if (child.ExitCode != 0 || message == null || (serving && !ready)) {
                status.Text = error.Contains("ELOCKED") ?
                    "Workspace busy. Close the other copy and retry. After an interruption wait 30 seconds." :
                    action == "preview" || action == "restore" ?
                    "Backup incomplete, changed or unavailable. Use a complete backup and separate destination." :
                    action == "reconcile" ?
                    "Still on hold. Check the original folder, configuration and contact history. See recovery instructions." :
                    error.Contains("Missing config.json") ?
                    "Missing config.json. Choose the right folder or restore a backup." :
                    "Could not open or copy. Check the folder, configuration, permissions and free space. Use a separate local destination.";
            } else if (serving) {
                status.Text = address == null ? "Stopped. You can close the browser tab." :
                    "Workspace closed unexpectedly. Retry in 30 seconds.";
            } else if (action == "preview") {
                status.Text = "Verified backup. " + message;
                if (autoOpen && !closing && MessageBox.Show(this,
                    message + "\n\nRestore into a new folder under:\n" + destination +
                    "\n\nOnly research is available until you reconcile newer restrictions with the stopped original.",
                    "Restore preview", MessageBoxButtons.OKCancel, MessageBoxIcon.Information,
                    MessageBoxDefaultButton.Button2) == DialogResult.OK)
                    BeginInvoke(new MethodInvoker(() => Run("restore", source, destination)));
            } else if (action == "restore") {
                folder.Text = message;
                status.Text = "Restored to a new folder. Research only until you reconcile with your original.";
            } else if (action == "reconcile") {
                status.Text = "Restrictions imported. Use this folder for future work. Recheck routes before drafting.";
            } else {
                status.Text = "Backup created in the chosen folder: " + Path.GetFileName(message);
            }
        } catch {
            status.Text = "Could not open Company Watch. Close the app and run setup again to repair.";
            if (child != null) child.StandardInput.Close();
        } finally {
            if (child != null) child.Dispose();
            child = null;
            address = null;
            RefreshButtons();
            if (closing) Close();
        }
    }
}
