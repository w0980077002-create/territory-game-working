import hashlib
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch
import warnings
import zipfile

import itch_zip_preflight as preflight


class ItchZipTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "game.zip"

    def archive(self, entries):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            with zipfile.ZipFile(self.path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for name, data in entries:
                    archive.writestr(name, data)
        return self.path

    def game(self, entries=()):
        return self.archive([("index.html", b"<html></html>"), *entries])

    def reject(self, entries, message=None):
        path = self.game(entries)
        with self.assertRaisesRegex(preflight.PreflightError, message or ".+"):
            preflight.preflight(path)

    def test_manifest_and_repeatability(self):
        path = self.game([("assets/", b""), ("assets/герой.txt", b"hero")])
        result = preflight.preflight(path)
        self.assertEqual(result, preflight.preflight(path))
        self.assertEqual(result["status"], "STRUCTURAL_CHECK_ONLY")
        self.assertEqual(result["file_count"], 2)
        self.assertEqual(result["uncompressed_bytes"], 17)
        self.assertEqual(result["archive_sha256"], hashlib.sha256(path.read_bytes()).hexdigest())
        self.assertEqual(result["files"][0]["sha256"], hashlib.sha256(b"hero").hexdigest())

    def test_missing_root_entry(self):
        for name in ("game/index.html", "Index.html"):
            with self.subTest(name=name), self.assertRaisesRegex(preflight.PreflightError, "root index"):
                preflight.preflight(self.archive([(name, b"play")]))

    def test_empty_index(self):
        with self.assertRaisesRegex(preflight.PreflightError, "root index"):
            preflight.preflight(self.archive([("index.html", b"")]))

    def test_unsafe_paths(self):
        for name in ("../file", "/absolute", "a/../b", "C:/file", "a\\b", "a//b", "./file", "a\nfile"):
            with self.subTest(name=name):
                self.reject([(name, b"x")], "unsafe")

    def test_long_utf8_path(self):
        self.reject([("я" * 121, b"x")], "overlength")

    def test_duplicate(self):
        self.reject([("index.html", b"duplicate")], "duplicate")

    def test_case_collision(self):
        self.reject([("A/a.js", b"x"), ("a/b.js", b"x")], "collision")

    def test_unicode_collision(self):
        self.reject([("café.js", b"x"), ("cafe\u0301.js", b"x")], "collision")

    def test_file_directory_collision(self):
        self.reject([("assets", b"x"), ("assets/a.js", b"x")], "collision")

    def test_symlink(self):
        link = zipfile.ZipInfo("link")
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        self.reject([(link, b"index.html")], "non-regular")

    def test_empty_directory_with_parent_entries(self):
        path = self.game([("assets/a.js", b"x"), ("assets/", b"")])
        self.assertEqual(preflight.preflight(path)["file_count"], 2)

    def test_disallowed_files(self):
        for name in ("assets/app.js.map", ".env.local", "a/id_ed25519", "key.PEM", ".git/config"):
            with self.subTest(name=name):
                self.reject([(name, b"x")], "disallowed")

    def test_unsupported_compression(self):
        info = zipfile.ZipInfo("asset")
        info.compress_type = zipfile.ZIP_BZIP2
        self.reject([(info, b"x")], "compression")

    def test_file_size_limit(self):
        with patch.object(preflight, "MAX_FILE", 13):
            self.reject([("asset", b"x" * 14)], "single-file")

    def test_total_size_limit(self):
        with patch.object(preflight, "MAX_TOTAL", 15):
            self.reject([("asset", b"123")], "total")

    def test_count_limit(self):
        with patch.object(preflight, "MAX_FILES", 1):
            self.reject([("asset", b"x")], "file-count")

    def test_archive_size_limit(self):
        path = self.game()
        with patch.object(preflight, "MAX_ARCHIVE", 10), self.assertRaisesRegex(preflight.PreflightError, "archive exceeds"):
            preflight.preflight(path)

    def test_bad_crc(self):
        with zipfile.ZipFile(self.path, "w", compression=zipfile.ZIP_STORED) as archive:
            archive.writestr("index.html", b"<html></html>")
        self.path.write_bytes(self.path.read_bytes().replace(b"<html></html>", b"<body></body>"))
        with self.assertRaises(zipfile.BadZipFile):
            preflight.preflight(self.path)

    def test_bad_archive_cli_nonzero(self):
        self.path.write_bytes(b"not a ZIP")
        self.assertEqual(preflight.main([str(self.path)]), 1)


if __name__ == "__main__":
    unittest.main()
