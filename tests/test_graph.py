import pytest

from graph import Graph


def test_add_node_and_edge():
    g = Graph(directed=False)
    g.add_node("A")
    g.add_edge("A", "B", 3)
    assert "A" in g.adjacency
    assert "B" in g.adjacency
    assert g.adjacency["A"]["B"] == 3
    # undirected: B->A should exist
    assert g.adjacency["B"]["A"] == 3


def test_negative_weight_raises():
    g = Graph()
    with pytest.raises(ValueError):
        g.add_edge("A", "B", -1)


def test_nodes_edges_counts_and_edges_contents():
    g = Graph()
    g.add_edge("A", "B", 1)
    g.add_edge("B", "C", 2)
    assert g.node_count() == 3
    # edge_count() uses unique undirected edges
    assert g.edge_count() == 2
    edges = {(u, v, w) for (u, v, w) in g.edges()}
    assert ("A", "B", 1) in edges or ("B", "A", 1) in edges
    assert ("B", "C", 2) in edges or ("C", "B", 2) in edges
