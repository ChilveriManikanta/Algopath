import sys
from importlib import import_module
from pathlib import Path
from shutil import copyfile
from unittest.mock import patch

import pytest

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def package(tmp_path, monkeypatch):
    pkg = tmp_path / "_algopath_import_test"
    pkg.mkdir()
    for name in ("__init__", "algorithms", "sample_data", "graph", "priority_queue"):
        copyfile(ROOT / f"{name}.py", pkg / f"{name}.py")
    monkeypatch.syspath_prepend(str(tmp_path))
    with patch.dict(sys.modules):  # Discard cached imports between cases.
        yield pkg


@pytest.mark.parametrize("as_package", [False, True], ids=["top-level", "package"])
def test_imports_use_matching_dependencies(package, as_package):
    prefix = f"{package.name}." if as_package else ""
    algorithms = import_module(prefix + "algorithms")
    sample_data = import_module(prefix + "sample_data")
    graph_module = import_module(prefix + "graph")
    queue_module = import_module(prefix + "priority_queue")

    assert algorithms.Graph is sample_data.Graph is graph_module.Graph
    assert algorithms.PriorityQueue is queue_module.PriorityQueue
    graph = sample_data.build_sample_graph()
    assert algorithms.dijkstra(graph, "Hyderabad", "Chennai").cost == 695


@pytest.mark.parametrize(
    "module, dependency",
    [("algorithms", "graph"), ("algorithms", "priority_queue"), ("sample_data", "graph")],
)
@pytest.mark.parametrize(
    "source, error, message",
    [
        ("raise ImportError('broken dependency')", ImportError, "broken dependency"),
        ("import _missing_algopath_dep", ModuleNotFoundError, "_missing_algopath_dep"),
    ],
    ids=["import-error", "missing-dependency"],
)
def test_package_import_propagates_failure(
    package, module, dependency, source, error, message
):
    # Bypass eager imports in __init__ so the module under test triggers the error.
    # Working top-level dependencies remain available via conftest.py.
    (package / "__init__.py").write_text("")
    (package / f"{dependency}.py").write_text(source)
    with pytest.raises(error, match=message):
        import_module(f"{package.name}.{module}")
