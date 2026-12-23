using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace Lookout
{
    internal static class Program
    {
        private const string DashboardUrl = "http://127.0.0.1:50690";
        private const string StateUrl = DashboardUrl + "/state";
        private const string QuitUrl = DashboardUrl + "/quit";

        [STAThread]
        private static int Main(string[] args)
        {
            bool signIn = false;
            bool tryMode = false;
            bool stopMode = false;
            bool onlyOwn = false;
            bool noOpen = false;
            bool showVersion = false;
            string runInstallerPath = null;
            int runInstallerArgStart = -1;

            for (int i = 0; i < args.Length; i++)
            {
                string arg = (args[i] ?? string.Empty).Trim().ToLowerInvariant();
                if (arg == "--run-installer" && i + 1 < args.Length)
                {
                    runInstallerPath = args[i + 1];
                    runInstallerArgStart = i + 2;
                    break;
                }
                if (arg == "--sign-in") signIn = true;
                else if (arg == "--try") tryMode = true;
                else if (arg == "--stop") stopMode = true;
                else if (arg == "--only-own") onlyOwn = true;
                else if (arg == "--no-open") noOpen = true;
                else if (arg == "--version" || arg == "-v") showVersion = true;
            }

            if (!string.IsNullOrEmpty(runInstallerPath))
            {
                return LaunchInstaller(runInstallerPath, args, runInstallerArgStart);
            }

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string exePath = Process.GetCurrentProcess().MainModule.FileName;
            string nodeExe = Path.Combine(baseDir, "runtime", "node.exe");
            string appDir = Path.Combine(baseDir, "app");
            string serverJs = Path.Combine(appDir, "server.cjs");
            string tryJs = Path.Combine(appDir, "try.cjs");
            string nodeModules = Path.Combine(baseDir, "node_modules");

            if (showVersion)
            {
                string ver = typeof(Program).Assembly.GetName().Version.ToString(3);
                MessageBox.Show("Lookout " + ver, "Lookout", MessageBoxButtons.OK, MessageBoxIcon.Information);
                return 0;
            }

            if (stopMode)
            {
                return StopController(nodeExe, onlyOwn);
            }

            if (!File.Exists(nodeExe) || !File.Exists(serverJs))
            {
                if (!signIn)
                {
                    MessageBox.Show(
                        "Lookout files are incomplete. Please reinstall Lookout.",
                        "Lookout",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
                return 1;
            }

            if (tryMode)
            {
                if (!File.Exists(tryJs))
                {
                    MessageBox.Show(
                        "Guest Mode files are missing. Please reinstall Lookout.",
                        "Lookout",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return 1;
                }
                return StartHiddenNode(nodeExe, "\"try.cjs\"", appDir, exePath, nodeModules, false, false);
            }

            if (IsReady())
            {
                if (!signIn && !noOpen)
                {
                    OpenBrowser(DashboardUrl + "/");
                }
                return 0;
            }

            if (signIn)
            {
                return StartHiddenNode(nodeExe, "\"server.cjs\" --sign-in", appDir, exePath, nodeModules, true, false);
            }

            return StartControllerAndOpen(nodeExe, appDir, exePath, nodeModules, !noOpen);
        }

        private static bool IsReady()
        {
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(StateUrl);
                req.Method = "GET";
                req.Timeout = 1500;
                req.ReadWriteTimeout = 1500;
                req.Proxy = null;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    if ((int)resp.StatusCode != 200) return false;
                    using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string body = reader.ReadToEnd();
                        return body.IndexOf("\"saved\"", StringComparison.Ordinal) >= 0;
                    }
                }
            }
            catch
            {
                return false;
            }
        }

        private static bool HasOwnNodeRunning(string bundledNodeExe)
        {
            if (string.IsNullOrEmpty(bundledNodeExe)) return false;
            string target = Path.GetFullPath(bundledNodeExe);
            foreach (Process p in Process.GetProcessesByName("node"))
            {
                try
                {
                    if (string.Equals(Path.GetFullPath(p.MainModule.FileName), target, StringComparison.OrdinalIgnoreCase))
                    {
                        return true;
                    }
                }
                catch { }
                finally { p.Dispose(); }
            }
            return false;
        }

        private static int StopController(string bundledNodeExe, bool onlyOwn)
        {
            if (onlyOwn && !HasOwnNodeRunning(bundledNodeExe))
            {
                return 0;
            }

            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create(QuitUrl);
                req.Method = "POST";
                req.ContentType = "application/json";
                req.Headers["Origin"] = DashboardUrl;
                req.Timeout = 2500;
                req.ReadWriteTimeout = 2500;
                req.Proxy = null;
                byte[] payload = Encoding.UTF8.GetBytes("{}");
                req.ContentLength = payload.Length;
                using (Stream s = req.GetRequestStream())
                {
                    s.Write(payload, 0, payload.Length);
                }
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    // Graceful quit accepted
                }
            }
            catch
            {
                // Not running or already stopping
            }

            for (int i = 0; i < 30; i++)
            {
                if (!IsReady()) break;
                Thread.Sleep(200);
            }

            // Ensure any leftover process running from our own bundled node.exe releases file locks before upgrade/uninstall.
            if (!string.IsNullOrEmpty(bundledNodeExe))
            {
                string target = Path.GetFullPath(bundledNodeExe);
                for (int attempt = 0; attempt < 10; attempt++)
                {
                    bool found = false;
                    foreach (Process p in Process.GetProcessesByName("node"))
                    {
                        try
                        {
                            string path = p.MainModule.FileName;
                            if (string.Equals(Path.GetFullPath(path), target, StringComparison.OrdinalIgnoreCase))
                            {
                                found = true;
                                if (attempt >= 5)
                                {
                                    p.Kill();
                                }
                            }
                        }
                        catch
                        {
                            // Process exited or access denied
                        }
                        finally
                        {
                            p.Dispose();
                        }
                    }
                    if (!found) break;
                    Thread.Sleep(250);
                }
            }

            return 0;
        }

        private static ProcessStartInfo BuildNodeStartInfo(
            string nodeExe,
            string arguments,
            string appDir,
            string exePath,
            string nodeModules,
            bool suppressAutoOpen,
            bool captureStderr
        )
        {
            ProcessStartInfo psi = new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = arguments,
                WorkingDirectory = appDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardError = captureStderr
            };

            string version = typeof(Program).Assembly.GetName().Version.ToString(3);
            psi.EnvironmentVariables["LOOKOUT_APP_EXE"] = exePath;
            psi.EnvironmentVariables["LOOKOUT_VERSION"] = version;
            psi.EnvironmentVariables["NODE_PATH"] = nodeModules;
            if (suppressAutoOpen)
            {
                psi.EnvironmentVariables["NO_OPEN"] = "1";
            }
            return psi;
        }

        private static int StartHiddenNode(
            string nodeExe,
            string arguments,
            string appDir,
            string exePath,
            string nodeModules,
            bool suppressAutoOpen,
            bool waitExit
        )
        {
            try
            {
                ProcessStartInfo psi = BuildNodeStartInfo(nodeExe, arguments, appDir, exePath, nodeModules, suppressAutoOpen, false);
                using (Process proc = Process.Start(psi))
                {
                    if (proc == null) return 1;
                    if (waitExit)
                    {
                        proc.WaitForExit();
                        return proc.ExitCode;
                    }
                }
                return 0;
            }
            catch (Exception ex)
            {
                if (!suppressAutoOpen)
                {
                    MessageBox.Show(
                        "Lookout could not start.\n\n" + ex.Message,
                        "Lookout",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                }
                return 1;
            }
        }

        private static int StartControllerAndOpen(
            string nodeExe,
            string appDir,
            string exePath,
            string nodeModules,
            bool openBrowser
        )
        {
            try
            {
                ProcessStartInfo psi = BuildNodeStartInfo(nodeExe, "\"server.cjs\"", appDir, exePath, nodeModules, true, false);
                using (Process proc = Process.Start(psi))
                {
                    if (proc == null)
                    {
                        ShowStartError("Unable to start the Lookout background service.");
                        return 1;
                    }

                    for (int i = 0; i < 75; i++)
                    {
                        Thread.Sleep(200);
                        if (IsReady())
                        {
                            if (openBrowser)
                            {
                                OpenBrowser(DashboardUrl + "/");
                            }
                            return 0;
                        }
                        if (proc.HasExited)
                        {
                            break;
                        }
                    }

                    ShowStartError("Lookout could not start. Check whether another application is using port 50690.");
                    return 1;
                }
            }
            catch (Exception ex)
            {
                ShowStartError("Lookout could not start.\n\n" + ex.Message);
                return 1;
            }
        }

        private static string QuoteArg(string value)
        {
            if (string.IsNullOrEmpty(value)) return "\"\"";
            if (value.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return value;
            return "\"" + value.Replace("\"", "\\\"") + "\"";
        }

        private static int LaunchInstaller(string installerPath, string[] args, int argStart)
        {
            if (!File.Exists(installerPath)) return 1;
            StringBuilder sb = new StringBuilder();
            for (int i = argStart; i < args.Length; i++)
            {
                if (sb.Length > 0) sb.Append(' ');
                sb.Append(QuoteArg(args[i]));
            }
            try
            {
                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = installerPath,
                    Arguments = sb.ToString(),
                    UseShellExecute = true
                };
                Process.Start(psi);
                return 0;
            }
            catch (System.ComponentModel.Win32Exception ex)
            {
                // ERROR_CANCELLED (1223): user declined the UAC prompt.
                return ex.NativeErrorCode == 1223 ? 2 : 1;
            }
            catch
            {
                return 1;
            }
        }

        private static void OpenBrowser(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            }
            catch
            {
                // Fallback to explorer if shell association fails
                try { Process.Start("explorer.exe", url); } catch { }
            }
        }

        private static void ShowStartError(string message)
        {
            MessageBox.Show(message, "Lookout", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
