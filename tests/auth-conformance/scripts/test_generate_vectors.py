import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
GENERATOR = ROOT / "scripts" / "generate_vectors.py"


class GeneratorOutputTests(unittest.TestCase):
    def run_generator(self, *args):
        return subprocess.run(
            [sys.executable, str(GENERATOR), *map(str, args)],
            capture_output=True,
            text=True,
        )

    def test_relative_output_requires_a_separate_directory(self):
        for args in (["--now-relative"], ["--now-relative", "--out", ROOT / "."]):
            with self.subTest(args=args):
                result = self.run_generator(*args)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("requires --out", result.stderr)

    def test_new_output_root_is_created(self):
        with tempfile.TemporaryDirectory() as tmp:
            for relative in (False, True):
                out = Path(tmp) / str(relative) / "new"
                args = ["--out", out]
                if relative:
                    args.insert(0, "--now-relative")
                with self.subTest(relative=relative):
                    result = self.run_generator(*args)
                    self.assertEqual(result.returncode, 0, result.stderr)
                    self.assertEqual(len(json.loads((out / "jwks.json").read_text())["keys"]), 2)
                    self.assertEqual(len(list((out / "vectors").glob("*.json"))), 14)


if __name__ == "__main__":
    unittest.main()
