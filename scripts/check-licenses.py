#!/usr/bin/env python3
"""Check declared lockfile license metadata, not legal ownership or clearance."""
import argparse
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
ALLOWED = {"MIT", "Apache-2.0", "MPL-2.0", "ISC", "0BSD", "BlueOak-1.0.0", "BSD-2-Clause", "(Apache-2.0 AND MIT)"}
# Exact metadata exceptions reviewed from the two installed upstream LICENSE files.
# This is NOT a commercial-use clearance or a generic Unlicense allowlist.
REVIEWED_EXACT = {
    ("node_modules/tweetnacl", "1.0.3", "Unlicense"),
    ("node_modules/tweetnacl-util", "0.15.1", "Unlicense"),
    # Buffer dependency: exact upstream BSD-3-Clause LICENSE reviewed.
    ("node_modules/ieee754", "1.2.1", "BSD-3-Clause"),
}
DOCS = ("docs/LICENSING_PLAN.md", "THIRD_PARTY_NOTICES.md", "docs/AI_PROVENANCE.md")


def inventory(lock):
    packages = lock.get("packages")
    if not isinstance(packages, dict) or "" not in packages:
        raise ValueError("Expected npm lockfile packages with root")
    result = []
    for path, pkg in sorted(packages.items()):
        if not path:
            continue
        if not isinstance(pkg, dict):
            raise ValueError(f"Invalid package: {path}")
        version, license_id = pkg.get("version"), pkg.get("license")
        if not isinstance(version, str) or not version.strip():
            raise ValueError(f"Missing version: {path}")
        if not isinstance(license_id, str) or (license_id not in ALLOWED and
                                                (path, version, license_id) not in REVIEWED_EXACT):
            raise ValueError(f"Missing or unreviewed declared license: {path}: {license_id!r}")
        result.append(dict(path=path, version=version, license=license_id,
                           dev=bool(pkg.get("dev")), optional=bool(pkg.get("optional"))))
    if not result:
        raise ValueError("Empty dependency inventory")
    return {"schemaVersion": 1, "source": "package-lock.json", "packages": result}


def validate(lock, recorded):
    expected = inventory(lock)
    if expected != recorded:
        raise ValueError("Dependency inventory differs from package-lock.json; update inventory and review upstream notices")
    return len(expected["packages"])


class LicenseChecks(unittest.TestCase):
    def setUp(self):
        self.lock = {"packages": {"": {}, "node_modules/example": {"version": "1.0.0", "license": "MIT"}}}
        self.recorded = inventory(self.lock)

    def test_valid(self):
        self.assertEqual(validate(self.lock, self.recorded), 1)

    def test_missing_license(self):
        del self.lock["packages"]["node_modules/example"]["license"]
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)

    def test_unreviewed_license(self):
        self.lock["packages"]["node_modules/example"]["license"] = "AGPL-3.0-only"
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)

    def test_exact_reviewed_license(self):
        self.lock["packages"]["node_modules/tweetnacl"] = {"version": "1.0.3", "license": "Unlicense"}
        self.assertEqual(len(inventory(self.lock)["packages"]), 2)
        self.lock["packages"]["node_modules/tweetnacl"]["version"] = "1.0.4"
        with self.assertRaises(ValueError):
            inventory(self.lock)

    def test_other_unlicense_package_is_rejected(self):
        self.lock["packages"]["node_modules/new"] = {"version": "1.0.3", "license": "Unlicense"}
        with self.assertRaises(ValueError):
            inventory(self.lock)

    def test_version_change(self):
        self.lock["packages"]["node_modules/example"]["version"] = "2.0.0"
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)

    def test_new_dependency(self):
        self.lock["packages"]["node_modules/new"] = {"version": "1.0", "license": "MIT"}
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)

    def test_removed_dependency(self):
        self.lock["packages"]["node_modules/other"] = {"version": "1.0", "license": "MIT"}
        recorded = inventory(self.lock)
        del self.lock["packages"]["node_modules/other"]
        with self.assertRaises(ValueError):
            validate(self.lock, recorded)

    def test_scope_change(self):
        self.lock["packages"]["node_modules/example"]["dev"] = True
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)

    def test_license_change(self):
        self.lock["packages"]["node_modules/example"]["license"] = "Apache-2.0"
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)

    def test_optional_change(self):
        self.lock["packages"]["node_modules/example"]["optional"] = True
        with self.assertRaises(ValueError):
            validate(self.lock, self.recorded)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(LicenseChecks)
        return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1
    try:
        for path in DOCS:
            if not (ROOT / path).read_text(encoding="utf-8").strip():
                raise ValueError(f"Missing or empty document: {path}")
        lock = json.loads((ROOT / "package-lock.json").read_text(encoding="utf-8"))
        recorded = json.loads((ROOT / "docs/license-inventory.json").read_text(encoding="utf-8"))
        count = validate(lock, recorded)
    except (ValueError, OSError, TypeError) as exc:
        print(f"License metadata check failed: {exc}", file=sys.stderr)
        return 1
    print(f"Checked {count} declared dependency licenses; human/legal review remains required.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
