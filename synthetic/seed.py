#!/usr/bin/env python3
"""Restore only HealthLens's tagged fictional records to the public SMART R4 sandbox.
Dry run by default; --apply permits creating missing records. Never deletes or overwrites.
Run separately from the SMART app; it does not bypass the app's authorization.
"""
import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

BASE = "https://r4.smarthealthit.org"
TAG = {"system": "https://wan-huang.github.io/Smart-App/synthetic", "code": "healthlens-fall-2026-demo"}
PREFIX = "healthlens-wh-2026-"

def resources():
    data = []
    for name in ("maple", "river"):
        bundle = json.loads((Path(__file__).parent / (name + ".json")).read_text())
        data.extend(e["resource"] for e in bundle["entry"])
    for r in data:
        if not r["id"].startswith(PREFIX) or TAG not in r.get("meta", {}).get("tag", []):
            raise ValueError("Refusing an unrecognized resource")
    return data

def request(path, method="GET", body=None):
    payload = json.dumps(body).encode() if body is not None else None
    headers = {"Accept": "application/fhir+json"}
    if payload:
        headers.update({"Content-Type": "application/fhir+json", "If-None-Match": "*"})
    try:
        with urlopen(Request(BASE + "/" + path, data=payload, headers=headers, method=method), timeout=30) as response:
            return json.load(response)
    except HTTPError as e:
        if e.code == 404 and method == "GET":
            return None
        raise

def seed(apply=False):
    all_resources = resources()
    print("Target: " + BASE + " (public synthetic sandbox)")
    print("Mode: " + ("restore missing fictional records" if apply else "dry run; no network requests"))
    missing = []
    for r in all_resources:
        path = r["resourceType"] + "/" + r["id"]
        if not apply:
            print("Would check/create:", path)
            continue
        existing = request(path)
        if existing is not None:
            if existing.get("resourceType") != r["resourceType"] or TAG not in existing.get("meta", {}).get("tag", []):
                raise RuntimeError("Refusing to touch a record without the HealthLens ownership tag: " + path)
            print("Already present, leaving unchanged:", path)
        else:
            missing.append(r)
    for r in missing:
        path = r["resourceType"] + "/" + r["id"]
        # Recheck before each create; If-None-Match guards concurrency when supported.
        if request(path) is not None:
            raise RuntimeError("Record appeared during restoration; refusing to overwrite: " + path)
        request(path, "PUT", r)
        restored = request(path)
        if not restored or TAG not in restored.get("meta", {}).get("tag", []):
            raise RuntimeError("Could not verify restored resource: " + path)
        print("Restored and verified:", path)
    print("Done. Search for HealthLensDemo in the SMART patient login if the restore was applied.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Create missing fictional records in the public SMART R4 sandbox.")
    args = parser.parse_args()
    seed(args.apply)
