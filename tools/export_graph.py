"""Build the small browser lookup from the actual AlgoPath search functions."""
import importlib.util
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "web" / "graph.json"


def build():
    # Give the root package a stable name even when the checkout is renamed.
    spec = importlib.util.spec_from_file_location("_algopath_web", ROOT / "__init__.py")
    package = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = package
    spec.loader.exec_module(package)
    from _algopath_web.sample_data import build_sample_graph

    graph = build_sample_graph()
    routes = {}
    for start in graph.nodes():
        for end in graph.nodes():
            if start == end:
                continue
            results = {}
            for name, search in package.ALGORITHMS.items():
                result = search(graph, start, end)
                results[name] = [result.path, result.cost, result.operations]
            routes[f"{start}|{end}"] = results
    return {"nodes": list(graph.nodes()), "edges": graph.edges(), "routes": routes}


if __name__ == "__main__":
    OUTPUT.write_text(json.dumps(build(), separators=(",", ":")) + "\n", encoding="utf-8")
