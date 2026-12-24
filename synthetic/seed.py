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

def request(path, method="GET", body=None, condition=None):
    payload = json.dumps(body).encode() if body is not None else None
    headers = {"Accept": "application/fhir+json"}
    if payload:
        headers.update({"Content-Type": "application/fhir+json", **(condition or {"If-None-Match": "*"})})
    try:
        with urlopen(Request(BASE + "/" + path, data=payload, headers=headers, method=method), timeout=30) as response:
            return json.load(response)
    except HTTPError as e:
        if e.code == 410 and method == "GET":
            return {"deleted": True}
        if e.code == 404 and method == "GET":
            return None
        raise

def owned(r, expected):
    return r and r.get("resourceType") == expected["resourceType"] and r.get("id") == expected["id"] and TAG in r.get("meta", {}).get("tag", [])

def check(r):
    path = r["resourceType"] + "/" + r["id"]
    existing = request(path)
    if existing is None:
        return {"If-None-Match": "*"}
    if existing.get("deleted"):
        history = request(path + "/_history?_count=2")
        entries = history.get("entry", [])
        if len(entries) != 2 or entries[0].get("request", {}).get("method") != "DELETE" or not owned(entries[1].get("resource"), r):
            raise RuntimeError("Deleted record ownership could not be verified: " + path)
        version = entries[0].get("response", {}).get("etag")
        if not version:
            raise RuntimeError("No deletion version: " + path)
        return {"If-Match": version}
    if not owned(existing, r):
        raise RuntimeError("Refusing to touch a record without the HealthLens ownership tag: " + path)
    return None

def seed(apply=False):
    from concurrent.futures import ThreadPoolExecutor
    all_resources = resources()
    print("Target: " + BASE + " (public synthetic sandbox)")
    print("Mode: " + ("restore missing fictional records" if apply else "dry run; no network requests"))
    if not apply:
        for r in all_resources:
            print("Would check/create:", r["resourceType"] + "/" + r["id"])
        return
    with ThreadPoolExecutor(max_workers=5) as executor:
        conditions = list(executor.map(check, all_resources))
    def restore(item):
        r, condition = item
        path = r["resourceType"] + "/" + r["id"]
        if condition is None:
            print("Already present, leaving unchanged:", path)
            return
        if check(r) != condition:
            raise RuntimeError("Record state changed; refusing to overwrite: " + path)
        request(path, "PUT", r, condition)
        if not owned(request(path), r):
            raise RuntimeError("Could not verify restored resource: " + path)
        print("Restored and verified:", path)
    pairs = list(zip(all_resources, conditions))
    # Patients must be restored before their dependent records.
    for item in pairs:
        if item[0]["resourceType"] == "Patient":
            restore(item)
    with ThreadPoolExecutor(max_workers=5) as executor:
        list(executor.map(restore, [item for item in pairs if item[0]["resourceType"] != "Patient"]))
    print("Done. Search for HealthLensDemo in the SMART patient login.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Create missing fictional records in the public SMART R4 sandbox.")
    args = parser.parse_args()
    seed(args.apply)
