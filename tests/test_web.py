"""The checked-in web snapshot must exactly match the existing Python engine."""
import json
import unittest
from pathlib import Path

from tools.export_graph import build

WEB = Path(__file__).resolve().parents[1] / "web"


def load(filename):
    return json.loads((WEB / filename).read_text(encoding="utf-8"))


class TestWebGraph(unittest.TestCase):
    def test_export_is_current(self):
        expected = json.loads(json.dumps(build()))
        self.assertEqual(load("graph.json"), expected, "Run python tools/export_graph.py")

    def test_every_route_follows_edges_and_has_the_displayed_cost(self):
        graph = load("graph.json")
        cities = load("cities.json")
        costs = {frozenset((a, b)): w for a, b, w in graph["edges"]}
        self.assertTrue(set(graph["nodes"]) <= cities.keys())
        self.assertEqual(len(graph["routes"]), 90)
        for key, options in graph["routes"].items():
            with self.subTest(key=key):
                self.assertEqual(set(options), {"dijkstra", "bfs", "dfs"})
                for path, cost, count in options.values():
                    self.assertEqual(key, f"{path[0]}|{path[-1]}")
                    self.assertGreater(count, 0)
                    self.assertEqual(cost, sum(costs[frozenset(edge)] for edge in zip(path, path[1:])))
                    self.assertLessEqual(options["dijkstra"][1], cost)
                    self.assertLessEqual(len(options["bfs"][0]), len(path))

    def test_demonstration(self):
        route = load("graph.json")["routes"]["Hyderabad|Chennai"]
        self.assertEqual(route["dijkstra"][1], 695)
        self.assertEqual(route["bfs"][1], 1425)
        self.assertEqual(route["dfs"][1], 1425)
        self.assertEqual(len(load("example.json")), 2)
