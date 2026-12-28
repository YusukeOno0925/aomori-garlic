"""Tests for the EC2 release command. No network or service access."""
from pathlib import Path
import runpy
from subprocess import CompletedProcess
import unittest
from unittest.mock import Mock, patch


class ManagerTest(unittest.TestCase):
    def setUp(self):
        script = Path(__file__).resolve().parents[1] / "ops/release_signup.py"
        ns = runpy.run_path(str(script))
        self.identify = ns["supervisor"]
        self.reload = ns["reload_app"]
        self.stop = ns["Stop"]
        self.root = Path("/srv/www/imnormal")
        self.scope = "/system.slice/example.service"
        self.pid = "101"
        self.args = b"/srv/www/imnormal/venv/bin/uvicorn\0main:app\0--port\08888\0"
        self.group = self.scope
        self.state = "active"
        self.ppid = "1"
        self.launch = Mock(side_effect=self.command)
        self.signal = Mock()
        self.identify.__globals__.update(
            listeners=lambda root: {101}, Path=self.fake_proc,
            subprocess=Mock(run=self.launch), os=Mock(kill=self.signal, path=ns["os"].path)
        )

    def fake_proc(self, prefix, pid):
        self.assertEqual((prefix, pid), ("/proc", "101"))
        data = {"cmdline": Mock(read_bytes=lambda: self.args),
                "status": Mock(read_text=lambda: "PPid:\t" + self.ppid),
                "cgroup": Mock(read_text=lambda: "0::" + self.scope)}
        class Proc:
            def __truediv__(self, key):
                return data[key]
        return Proc()

    def command(self, args, **kwargs):
        self.assertTrue(kwargs["capture_output"])
        self.assertGreater(kwargs["timeout"], 0)
        if "show" in args:
            body = "MainPID={}\nActiveState={}\nControlGroup={}\nWorkingDirectory={}\n".format(
                self.pid, self.state, self.group, self.root)
            return CompletedProcess(args, 0, body)
        return CompletedProcess(args, 0)

    def test_system_unit(self):
        plan = self.identify(self.root)
        self.assertEqual(plan, ("system", "example.service"))
        self.reload(plan, self.root)
        self.assertEqual(self.launch.call_args[0][0],
                         ["sudo", "-n", "systemctl", "restart", "example.service"])
        self.signal.assert_not_called()

    def test_user_unit(self):
        self.group = self.scope = "/user.slice/user-1000.slice/user@1000.service/app.slice/uv.service"
        plan = self.identify(self.root)
        self.assertEqual(plan, ("user", "uv.service"))
        self.reload(plan, self.root)
        self.assertEqual(self.launch.call_args[0][0], ["systemctl", "--user", "restart", "uv.service"])

    def test_uvicorn_reload_watch(self):
        self.args += b"--reload\0"
        plan = self.identify(self.root)
        self.assertEqual(plan, ("auto", 101))
        self.reload(plan, self.root)
        self.launch.assert_not_called()
        self.signal.assert_not_called()

    def test_wrong_unit_or_executable(self):
        for attr, val in (("state", "failed"), ("pid", "222"), ("group", "/system.slice/other.service"),
                          ("scope", "/system.slice/sshd.service"), ("scope", "/user.slice/session-15.scope"),
                          ("args", b"python3\0script.py\0"), ("args", b"uvicorn\0other:app\0")):
            with self.subTest(attr=attr), patch.object(self, attr, val), self.assertRaises(self.stop):
                self.identify(self.root)
        for call in self.launch.call_args_list:
            self.assertIn("show", call[0][0])
        self.signal.assert_not_called()

    def test_gunicorn(self):
        self.args = b"/venv/bin/gunicorn\0main:app\0"
        self.scope = "/user.slice/session-15.scope"
        self.assertEqual(self.identify(self.root), ("hup", 101))
        self.args += b"--preload\0"
        with self.assertRaises(self.stop):
            self.identify(self.root)
        self.signal.assert_not_called()

    def test_unverified_gunicorn_service(self):
        self.args = b"gunicorn\0main:app\0"
        self.pid = "222"
        with self.assertRaises(self.stop):
            self.identify(self.root)
        self.signal.assert_not_called()

    def test_invalid_restart_target(self):
        for unit in ("", "x", "-h.service", "one.service two.service", "other/*"):
            with self.assertRaises(self.stop):
                self.reload(("system", unit), self.root)
        self.launch.assert_not_called()
        self.signal.assert_not_called()


if __name__ == "__main__":
    unittest.main()
