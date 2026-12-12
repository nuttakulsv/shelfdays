"""Run: python3 examples/python.py http://localhost:8787 butter"""
import json
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import urlopen

base = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8787").rstrip("/")
query = sys.argv[2] if len(sys.argv) > 2 else "butter"


def request(path, parameters=None):
    url = base + path + "?" + urlencode(parameters or {})
    try:
        with urlopen(url, timeout=10) as response:
            return json.load(response)
    except HTTPError as error:
        details = json.load(error)
        raise RuntimeError(str(error.code) + ": " + details["error"]["message"]) from error


try:
    results = request("/v1/foods", {"q": query, "limit": 1})
    if results["source"].get("notice"):
        print(results["source"]["notice"])
    if not results["foods"]:
        raise RuntimeError("No matching food. Try a different search.")
    food = request("/v1/foods/" + str(results["foods"][0]["id"]))
    place = next(iter(food["storage"]), None)
    if place is None:
        raise RuntimeError("This record has no storage guidance.")
    condition = next(iter(food["storage"][place]))
    answer = request("/v1/storage", {"food": str(food["id"]), "place": place, "condition": condition})
    print(answer["sentence"])
    print(json.dumps(answer, indent=2, ensure_ascii=False))
except (RuntimeError, URLError, ValueError, KeyError, TimeoutError) as error:
    print(str(error), file=sys.stderr)
    sys.exit(1)
