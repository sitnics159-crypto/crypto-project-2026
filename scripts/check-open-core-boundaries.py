#!/usr/bin/env python3
"""Validate a review-only licensing scope; never grant rights."""
import hashlib
import json
from pathlib import Path, PurePosixPath
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]

def validate(data, tracked, blob_for):
    if data.get("schema_version") != 1 or data.get("license_grant") is not False:
        raise ValueError("Review-only manifest required")
    if data.get("default_status") != "unreviewed-excluded" or data.get("proposed_license") != "Apache-2.0":
        raise ValueError("Unexpected license scope policy")
    if any("/" not in p and p.lower() in {"license", "license.md", "license.txt", "copying", "copying.md", "copying.txt"} for p in tracked):
        raise ValueError("Root license requires a separate approved adoption change")
    seen = set()
    candidates = 0
    for row in data["reviewed"]:
        path = row["path"]
        parts = PurePosixPath(path).parts
        if not parts or path.startswith("/") or ".." in parts or path in seen or path not in tracked:
            raise ValueError(f"Invalid, duplicate or absent path: {path}")
        seen.add(path)
        if row["status"] not in {"candidate", "shared-review", "excluded"}:
            raise ValueError(f"Unknown status: {path}")
        if not row["reason"].strip():
            raise ValueError(f"Missing reason: {path}")
        sha = row["reviewed_blob"]
        if len(sha) != 40 or any(c not in "0123456789abcdef" for c in sha):
            raise ValueError(f"Invalid review blob: {path}")
        if row["status"] == "candidate":
            candidates += 1
            if parts[0] in {"commercial", "account", "server", "dist", "node_modules", ".github"}:
                raise ValueError(f"Protected area cannot be candidate: {path}")
            if blob_for(path) != sha:
                raise ValueError(f"Candidate changed since review: {path}")
    if not candidates:
        raise ValueError("Missing candidate")
    return candidates, len(seen)

class BoundaryTests(unittest.TestCase):
    def setUp(self):
        self.sha = "a" * 40
        self.data = {"schema_version": 1, "license_grant": False, "default_status": "unreviewed-excluded", "proposed_license": "Apache-2.0", "reviewed": [{"path":"core.mjs","status":"candidate","reviewed_blob":self.sha,"reason":"Review only"}]}
        self.paths = {"core.mjs"}
    def check(self):
        return validate(self.data, self.paths, lambda _: self.sha)
    def test_valid(self):
        self.assertEqual(self.check(), (1,1))
    def test_blanket_license(self):
        self.paths.add("LICENSE")
        with self.assertRaises(ValueError): self.check()
    def test_grant(self):
        self.data["license_grant"] = True
        with self.assertRaises(ValueError): self.check()
    def test_protected_candidate(self):
        self.paths.add("commercial/pay.mjs")
        self.data["reviewed"][0]["path"] = "commercial/pay.mjs"
        with self.assertRaises(ValueError): self.check()
    def test_changed_candidate(self):
        self.data["reviewed"][0]["reviewed_blob"] = "b"*40
        with self.assertRaises(ValueError): self.check()
    def test_unlisted_excluded(self):
        self.paths.add("new.mjs")
        self.assertEqual(self.check(), (1,1))
    def test_absent(self):
        self.paths.clear()
        with self.assertRaises(ValueError): self.check()

def main():
    if "--self-test" in sys.argv:
        return 0 if unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(BoundaryTests)).wasSuccessful() else 1
    try:
        tracked = set(subprocess.check_output(["git","ls-files","-z"],cwd=ROOT).decode().rstrip("\0").split("\0"))
        def blob(path):
            raw = (ROOT/path).read_bytes()
            return hashlib.sha1(b"blob "+str(len(raw)).encode()+b"\0"+raw).hexdigest()
        data = json.loads((ROOT/"docs/open-core-boundaries.json").read_text())
        count,total = validate(data, tracked, blob)
        print(f"Validated {total} reviewed paths, {count} candidates; no license granted.")
        return 0
    except (ValueError, OSError, KeyError, TypeError, subprocess.CalledProcessError) as e:
        print(f"Boundary check failed: {e}", file=sys.stderr)
        return 1

if __name__ == "__main__":
    sys.exit(main())
