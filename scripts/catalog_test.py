"""Unit tests for scripts/catalog.py."""

import io
import json
import subprocess
import sys
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import catalog  # noqa: E402


class ParseResearchOutputTests(unittest.TestCase):
    def test_parses_valid_json_array(self):
        payload = json.dumps({
            "status": "SUCCESS",
            "response": json.dumps([{"id": "sample", "title": "Sample"}]) + "\n",
        })
        result = catalog.parse_research_output(payload, 0, ["agy"], 1)
        self.assertEqual(result, [{"id": "sample", "title": "Sample"}])

    def test_strips_markdown_fences(self):
        payload = json.dumps({
            "status": "SUCCESS",
            "response": "```json\n[\"Existing: Sample\"]\n```",
        })
        result = catalog.parse_research_output(payload, 0, ["agy"], 1)
        self.assertEqual(result, ["Existing: Sample"])

    def test_surfaces_error_payload(self):
        payload = json.dumps({
            "status": "ERROR",
            "response": "",
            "error": "print timeout after 10m0s",
        })
        with self.assertRaisesRegex(ValueError, "Antigravity failed: print timeout"):
            catalog.parse_research_output(payload, 3, ["agy"], 1)

    def test_raises_called_process_error_when_nonzero_without_json(self):
        with self.assertRaises(subprocess.CalledProcessError):
            catalog.parse_research_output("", 2, ["agy"], 1)

    def test_rejects_malformed_envelope_or_answer(self):
        with self.assertRaisesRegex(ValueError, "malformed JSON output"):
            catalog.parse_research_output("{not-json", 0, ["agy"], 1)

        bad_answer = json.dumps({"status": "SUCCESS", "response": "{not-json"})
        with self.assertRaisesRegex(ValueError, "malformed JSON answer"):
            catalog.parse_research_output(bad_answer, 0, ["agy"], 1)

    def test_rejects_wrong_result_count_or_non_list(self):
        wrong_type = json.dumps({"status": "SUCCESS", "response": '{"id": "a"}'})
        with self.assertRaisesRegex(ValueError, "Expected one Antigravity result"):
            catalog.parse_research_output(wrong_type, 0, ["agy"], 1)

        wrong_count = json.dumps({"status": "SUCCESS", "response": '["only-one"]'})
        with self.assertRaisesRegex(ValueError, "Expected one Antigravity result"):
            catalog.parse_research_output(wrong_count, 0, ["agy"], 2)


class ResearchSubprocessTests(unittest.TestCase):
    def test_research_writes_brief_and_invokes_agy(self):
        library = {"taxonomy": {}, "disciplines": {}, "resources": []}
        observed = {}

        class FakePopen:
            def __init__(self, command, **kwargs):
                observed["command"] = command
                observed["cwd"] = kwargs["cwd"]
                observed["stdin"] = kwargs["stdin"]
                observed["brief_exists"] = (Path(kwargs["cwd"]) / "research-brief.md").is_file()
                observed["brief_text"] = (Path(kwargs["cwd"]) / "research-brief.md").read_text(encoding="utf-8")
                self.returncode = 0

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def communicate(self, timeout=None):
                observed["timeout"] = timeout
                return (json.dumps({"status": "SUCCESS", "response": '["Existing: Foo"]'}), None)

            def kill(self):
                observed["killed"] = True

        stderr = io.StringIO()
        with mock.patch("catalog.subprocess.Popen", FakePopen), redirect_stderr(stderr):
            result = catalog.research(["Foo"], library)

        self.assertEqual(result, ["Existing: Foo"])
        self.assertEqual(observed["stdin"], subprocess.DEVNULL)
        self.assertTrue(observed["brief_exists"])
        self.assertIn("Kian's inputs:\n[\"Foo\"]", observed["brief_text"])
        self.assertIn("title/name", observed["brief_text"])
        self.assertIn("publisher/catalog summary", observed["brief_text"])
        self.assertIn("table of contents / syllabus / episode list", observed["brief_text"])
        self.assertIn("prerequisiteTopics", observed["brief_text"])
        self.assertIn('Keep description empty ("")', observed["brief_text"])
        self.assertNotIn("opencode", observed["brief_text"].lower())
        self.assertNotIn("webfetch", observed["brief_text"].lower())
        cmd = observed["command"]
        self.assertEqual(cmd[0], "agy")
        self.assertIn("gemini-4-hydrogen-high", cmd)
        self.assertIn("high", cmd)
        self.assertIn("--disable-slash-commands", cmd)
        self.assertIn("--dangerously-skip-permissions", cmd)
        self.assertIn("--output-format", cmd)
        self.assertNotIn("--sandbox", cmd)
        self.assertIn("Antigravity", stderr.getvalue())
        self.assertIn("high effort", stderr.getvalue())

    def test_research_heartbeat_and_timeout_guard(self):
        library = {"taxonomy": {}, "disciplines": {}, "resources": []}
        observed = {"calls": 0, "killed": False}

        class HangingPopen:
            def __init__(self, command, **kwargs):
                self.returncode = None

            def __enter__(self):
                return self

            def __exit__(self, exc_type, exc, tb):
                return False

            def communicate(self, timeout=None):
                observed["calls"] += 1
                raise subprocess.TimeoutExpired(cmd="agy", timeout=timeout)

            def kill(self):
                observed["killed"] = True

        stderr = io.StringIO()
        monotonic_values = iter([0.0, 0.0, 0.5, 0.5, 2.0])
        with (
            mock.patch.object(catalog, "PRINT_TIMEOUT_SECONDS", 1),
            mock.patch.object(catalog, "HEARTBEAT_SECONDS", 1),
            mock.patch("catalog.time.monotonic", side_effect=lambda: next(monotonic_values)),
            mock.patch("catalog.subprocess.Popen", HangingPopen),
            redirect_stderr(stderr),
        ):
            with self.assertRaisesRegex(TimeoutError, "timed out after 1s"):
                catalog.research(["Foo"], library)

        self.assertTrue(observed["killed"])
        self.assertIn("Waiting for Antigravity", stderr.getvalue())


class HydrateTaxonomyTests(unittest.TestCase):
    @staticmethod
    def _topic_payload(topic_id, name, subfield_id, subfield_name, field_id, field_name, domain_id, domain_name):
        return {
            "id": f"https://openalex.org/{topic_id}",
            "display_name": name,
            "subfield": {"id": f"https://openalex.org/subfields/{subfield_id}", "display_name": subfield_name},
            "field": {"id": f"https://openalex.org/fields/{field_id}", "display_name": field_name},
            "domain": {"id": f"https://openalex.org/domains/{domain_id}", "display_name": domain_name},
        }

    def test_hydrates_taught_and_prerequisite_topics(self):
        payloads = {
            ("topics", "T10214"): self._topic_payload(
                "T10214", "Psychotherapy Techniques and Applications",
                "3203", "Clinical Psychology", "32", "Psychology", "2", "Social Sciences",
            ),
            ("topics", "T10136"): self._topic_payload(
                "T10136", "Statistical Methods and Inference",
                "2613", "Statistics and Probability", "26", "Mathematics", "3", "Physical Sciences",
            ),
            ("keywords", "psychotherapy"): {
                "id": "https://openalex.org/keywords/psychotherapy",
                "display_name": "psychotherapy",
            },
        }
        resources = [{
            "id": "great-psychotherapy-debate",
            "topics": ["T10214"],
            "prerequisiteTopics": ["T10136"],
            "keywords": ["psychotherapy"],
        }]
        with mock.patch("catalog.fetch_openalex", side_effect=lambda kind, entity_id, _cache: payloads[(kind, entity_id)]):
            taxonomy = catalog.hydrate_taxonomy(resources)

        self.assertEqual(taxonomy["domains"], {"2": {"name": "Social Sciences"}, "3": {"name": "Physical Sciences"}})
        self.assertEqual(taxonomy["fields"], {
            "26": {"name": "Mathematics", "domainId": "3"},
            "32": {"name": "Psychology", "domainId": "2"},
        })
        self.assertEqual(taxonomy["subfields"], {
            "2613": {"name": "Statistics and Probability", "fieldId": "26"},
            "3203": {"name": "Clinical Psychology", "fieldId": "32"},
        })
        self.assertEqual(taxonomy["topics"], {
            "T10136": {"name": "Statistical Methods and Inference", "subfieldId": "2613"},
            "T10214": {"name": "Psychotherapy Techniques and Applications", "subfieldId": "3203"},
        })
        self.assertEqual(taxonomy["keywords"], {"psychotherapy": {"name": "psychotherapy"}})

    def test_rejects_missing_or_invalid_prerequisite_topics(self):
        base = {"id": "sample", "topics": ["T10214"], "keywords": []}
        with self.assertRaisesRegex(ValueError, "prerequisite topic IDs"):
            catalog.hydrate_taxonomy([base])

        for bad in (None, "T10136", [123]):
            with self.assertRaisesRegex(ValueError, "prerequisite topic IDs"):
                catalog.hydrate_taxonomy([{**base, "prerequisiteTopics": bad}])

        with mock.patch("catalog.fetch_openalex", side_effect=catalog.fetch_openalex) as _:
            # Format validation in fetch_openalex rejects invalid OpenAlex topic IDs before network access.
            with mock.patch("catalog.urllib.request.urlopen") as urlopen_mock:
                urlopen_mock.return_value.__enter__.return_value.read.return_value = json.dumps(
                    self._topic_payload(
                        "T10214", "Psychotherapy Techniques and Applications",
                        "3203", "Clinical Psychology", "32", "Psychology", "2", "Social Sciences",
                    )
                ).encode("utf-8")
                with self.assertRaisesRegex(ValueError, "Invalid OpenAlex topic ID format"):
                    catalog.hydrate_taxonomy([{**base, "prerequisiteTopics": ["bad-topic"]}])


if __name__ == "__main__":
    unittest.main()
