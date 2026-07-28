import pytest

from priority_queue import PriorityQueue


def test_push_pop_min_ordering():
    pq = PriorityQueue()
    pq.push(5, "a")
    pq.push(1, "b")
    pq.push(3, "c")
    assert len(pq) == 3
    p1, i1 = pq.pop_min()
    assert i1 == "b" and p1 == 1
    p2, i2 = pq.pop_min()
    assert i2 == "c" and p2 == 3
    p3, i3 = pq.pop_min()
    assert i3 == "a" and p3 == 5
    assert len(pq) == 0


def test_pop_empty_raises():
    pq = PriorityQueue()
    with pytest.raises(IndexError):
        pq.pop_min()
