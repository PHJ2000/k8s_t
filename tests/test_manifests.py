"""브라우저와 CLI의 배포 구성 직렬화를 서로 다른 파서로 대조한다."""

import json
import subprocess
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]


class ManifestTests(unittest.TestCase):
    def objects(self, expression):
        script = (
            "import {OPTION,BASE,manifestObjects,fullYaml} from './app/web/engine.js'; const p="
            + expression
            + ";console.log(JSON.stringify([manifestObjects(p),fullYaml(p)]))"
        )
        output = subprocess.check_output(
            ["node", "--input-type=module", "-e", script], cwd=ROOT
        )
        spec, text = json.loads(output)
        self.assertEqual(list(spec.values()), list(yaml.safe_load_all(text)))
        return spec

    def test_checked_in_policy(self):
        for key, obj in self.objects("OPTION").items():
            self.assertEqual(
                yaml.safe_load(
                    (ROOT / "k8s" / (key + ".yaml")).read_text(encoding="utf-8")
                ),
                obj,
            )

    def test_options(self):
        for expression in [
            "BASE",
            "{...OPTION,max:100,up:50,window:0}",
            "{...BASE,target:95,min:5,limit:8000}",
        ]:
            data = self.objects(expression)
            pod = data["deployment"]["spec"]["template"]
            self.assertEqual(
                pod["metadata"]["labels"], data["service"]["spec"]["selector"]
            )
            self.assertNotIn("replicas", data["deployment"]["spec"])
            self.assertEqual(
                data["hpa"]["spec"]["scaleTargetRef"]["name"],
                data["deployment"]["metadata"]["name"],
            )
            self.assertEqual(
                pod["spec"]["containers"][0]["securityContext"]["capabilities"]["drop"],
                ["ALL"],
            )
