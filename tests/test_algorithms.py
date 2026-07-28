from algorithms import bfs, dfs, dijkstra
from sample_data import build_sample_graph


def test_searches_on_sample_graph():
    g = build_sample_graph()
    start, goal = "Hyderabad", "Chennai"

    b = bfs(g, start, goal)
    assert b.found is True
    # BFS cost is computed as sum of weights along found path; it should be > 0
    assert b.cost > 0

    d = dfs(g, start, goal)
    assert d.found is True
    assert d.cost > 0

    dj = dijkstra(g, start, goal)
    assert dj.found is True
    # Known optimal cost for sample_data path is 695 (Hyderabad->Vijayawada->Guntur->Nellore->Chennai)
    assert dj.cost == 695
