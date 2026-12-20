"""Check BookMate's local SAM expansion using the SAM CLI's translator."""
import os
from pathlib import Path
import unittest

from samtranslator.parser.parser import Parser
from samtranslator.translator.translator import Translator
from samtranslator.yaml_helper import yaml_parse


def resolve_origins(value, origins):
    if isinstance(value, dict) and value.keys() == {"Ref"} and value["Ref"] == "AllowedOrigins":
        return origins
    if isinstance(value, dict) and value.keys() == {"Fn::Join"}:
        separator, values = value["Fn::Join"]
        return separator.join(resolve_origins(values, origins))
    if isinstance(value, list):
        return [resolve_origins(item, origins) for item in value]
    return value


class CorsTemplateTest(unittest.TestCase):
    def test_expanded_cors_and_authentication(self):
        os.environ.setdefault("AWS_DEFAULT_REGION", "ap-south-1")
        template_path = Path(__file__).resolve().parent.parent / "infrastructure/template.yaml"
        local = ["http://localhost:8443", "http://127.0.0.1:8443"]
        frontend = [*local, "https://dexample.cloudfront.net"]
        descriptions = []

        for origins in (local, frontend):
            template = yaml_parse(template_path.read_text(encoding="utf-8"))
            for name, resource in template["Resources"].items():
                if resource["Type"] == "AWS::Serverless::Function":
                    resource["Properties"]["CodeUri"] = f"s3://example-bookmate-builds/{name}.zip"
            resources = Translator({}, Parser()).translate(
                template, parameter_values={"AllowedOrigins": origins}
            )["Resources"]
            http_api = resources["HttpApi"]
            self.assertEqual(http_api["Type"], "AWS::ApiGatewayV2::Api")
            body = http_api["Properties"]["Body"]
            self.assertEqual(resolve_origins(body["x-amazon-apigateway-cors"]["allowOrigins"], origins), origins)
            descriptions.append(resolve_origins(body["info"]["description"], origins))
            self.assertFalse(body["paths"]["/health"]["get"].get("security"))
            self.assertTrue(any("CognitoJwt" in scheme for scheme in body["paths"]["/me"]["get"]["security"]))
            self.assertIn("jwtConfiguration", body["components"]["securitySchemes"]["CognitoJwt"]["x-amazon-apigateway-authorizer"])

            s3_origins = resources["BookImages"]["Properties"]["CorsConfiguration"]["CorsRules"][0]["AllowedOrigins"]
            self.assertEqual(resolve_origins(s3_origins, origins), origins)
            socket_origins = resources["RealtimeAuthFunction"]["Properties"]["Environment"]["Variables"]["ALLOWED_ORIGINS"]
            self.assertEqual(resolve_origins(socket_origins, origins), ",".join(origins))

        self.assertNotEqual(*descriptions)
        self.assertIn(frontend[-1], descriptions[1])


if __name__ == "__main__":
    unittest.main()
