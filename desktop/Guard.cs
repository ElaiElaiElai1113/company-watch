using System.Threading;
using System.Windows.Forms;

static class DesktopGuard {
    public static Mutex Acquire() {
        bool first;
        var guard = new Mutex(false, @"Local\CompanyWatchDesktop", out first);
        if (first) return guard;
        guard.Dispose();
        MessageBox.Show("Company Watch is already open. Return to its window or close it before running setup.",
                        "Company Watch");
        return null;
    }
}
