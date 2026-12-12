"""Run: python3 examples/python.py http://localhost:8787 butter"""
import json
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

base = (sys.argv[1] if len(sys.argv) > 1 else "https://shelfdays.nuttakul-sv.workers.dev").rstrip("/")
query = sys.argv[2] if len(sys.argv) > 2 else "butter"


def request(path, parameters=None):
    url = base + path + "?" + urlencode(parameters or {})
    try:
        with urlopen(url, timeout=10) as response:
            if response.headers.get_content_type() != "application/json":
                raise RuntimeError("Expected JSON, HTTP " + str(response.status))
            return json.load(response)
    except HTTPError as error:
        if error.headers.get_content_type() != "application/json":
            raise RuntimeError("HTTP " + str(error.code)) from error
        details = json.load(error)
        raise RuntimeError(str(error.code) + ": " + details["error"]["message"]) from error


try:
    answer = request("/v1/storage", {"food": query, "place": "fridge"})
    print(answer["food"]["name"], answer["food"]["subtitle"] or "", answer["sentence"], answer["disclaimer"])
    print(json.dumps(answer, indent=2, ensure_ascii=False))
except (RuntimeError, URLError, ValueError, KeyError, TimeoutError) as error:
    print(str(error), file=sys.stderr)
    sys.exit(1)
