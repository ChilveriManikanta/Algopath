# AlgoPath

Plan a drive on a map or explore how a graph search chooses a path. The web interface runs as a static site. The original Python and Java command-line programs work independently.

## Run the web planner

From the repository root, run the following command and open [localhost:8000](http://localhost:8000/).

```bash
python -m http.server 8000 --bind 127.0.0.1 --directory web
```

No API key or build step is required for personal use. Serve the **contents of `web/`** on any HTTPS static host that supports JavaScript modules (`.mjs`, `text/javascript`). Opening the HTML as a local file will prevent module and data loading. Geolocation and the clipboard need a secure context such as HTTPS or localhost.

### Route planner

1. Start with the saved Hyderabad–Chennai example. Select **Find routes** for a new OSRM estimate.
2. Select an Indian city from the local suggestions, enter `latitude, longitude`, use your location, or select **Pick on map**. For other places, type a name and select **Search worldwide** or press Enter.
3. City suggestions mark approximate centres. To choose a particular entrance, select the target beside a place and drag the map under the crosshair or tap a street. Zoom to street level and select **Use pin**. Cancel to keep the previous location.
4. Add up to three stops in travel order. Two-point trips request alternate routes. The routing service may return only one option.
5. Choose a route card or its time label. Open **Directions** and select a step to zoom to the maneuver. **Open in Google Maps** sends the selected stops to Google for a separate route calculation. The path may differ.
6. Use the bookmark to save the trip on this browser. A shared link carries the place names and coordinates in its URL fragment. Opening the link asks for confirmation before recalculating. Access to a private deployment is still required.

**Location accuracy**

- **Use my location** requests a fresh high-accuracy reading for up to 12 seconds. It stops early if the device reports a radius of 20 m or less. Check the estimated radius on the map and adjust the pin if needed. Decimal places do not guarantee GPS accuracy. Location monitoring stops on completion or cancellation. Saving or sharing the trip includes the confirmed coordinates as a static pin.
- A dashed line shows the straight-line gap from a pin to its driving road. For gaps of 10 m or more, choose the distance in the results to inspect both points. The gap does not imply pedestrian access. If any stop is over 150 m from the matched road, select a closer public entrance.

Travel times exclude live traffic. Directions summarize OSRM maneuvers. Check local signage and current conditions when traveling. The planner opens with OpenStreetMap. A generalized regional map is available for southern India at smaller scales. Pin placement always uses the street map.

### Algorithm lab

Select two of the ten sample cities to see Python-generated paths. Use **Trace path** to follow the result. Dashed lines represent other graph connections. These costs are illustrative graph weights, independent of the OSRM driving distances.

| Algorithm | Selection rule | Hyderabad to Chennai cost | Nodes visited | Complexity |
| --- | --- | ---: | ---: | --- |
| Dijkstra | Lowest total nonnegative weight | 695 | 10 | O((V + E) log V) |
| BFS | Fewest edges | 1425 | 10 | O(V + E) |
| DFS | First path in depth-first order | 1425 | 6 | O(V + E) |

`tools/export_graph.py` runs the existing Python algorithms for all 90 ordered pairs. After changing `sample_data.py` or the algorithms, regenerate the lookup and run the tests from the repository root with Python 3.10+ and Node.js 22+.

```bash
python tools/export_graph.py
python -m unittest discover -s tests -p test_web.py
node --test tests/routing.test.mjs
```

The tests check all 270 graph results for path validity, cost and consistency with the engine. Routing adapter tests use local fixtures, so CI does not contact public map services.

## Services, privacy and credits

The browser calls map providers directly. Service URLs are grouped in `web/routing.mjs`. Use the sample defaults for light interactive use only. For a public or high-volume service, switch to hosted or self-managed endpoints that support the expected traffic, enforce quotas across clients and review provider policies. Never embed a private API key in browser code.

- [OSRM](https://project-osrm.org/) receives coordinates for driving directions. The planner uses its [route service](https://project-osrm.org/docs/v5.24.0/api/#route-service) with a 150 m limit per stop. The browser checks the distance independently. The initial `web/example.json` retains the full route geometry and matched road points for the opening trip. [Demo server policy](https://github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy).
- [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) receives explicit worldwide searches. Keystroke suggestions use `web/cities.json` locally. Search results are cached for the session and requests are spaced at least 1.1 seconds apart per page.
- [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) provide map, search and road data under ODbL. Street maps request visible tiles using browser caching. Tile requests reveal the area in view, including during pin previews. [Tile policy](https://operations.osmfoundation.org/policies/tiles/). Routes and searches require connectivity. The regional overview, example and graph data ship with the app.
- `web/atlas.json` contains simplified regional geometry from [Natural Earth](https://www.naturalearthdata.com/) including land, roads, rivers and administrative lines. Coordinates use delta-encoded longitude and latitude at 0.001° precision. Hill shading uses terrain roughness from [Mapzen terrain tiles](https://registry.opendata.aws/terrain-tiles/) with global GMTED2010 and SRTM data courtesy of USGS and ETOPO1 from NOAA. [Terrain attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The local city list combines Natural Earth populated places with selected Indian cities and updated labels.
- The web bundle includes [Leaflet 1.9.4](web/vendor/leaflet-LICENSE.txt) and [DM Sans](web/vendor/font-LICENSE.txt). No remote fonts, tracking scripts or account setup are required.

## Python and Java tools

The Python package is the checkout root. From its **parent directory**, using the default checkout name `Algopath`, run the following commands. Adjust the module name if the directory was renamed.

```bash
python -m pip install matplotlib networkx
python -m Algopath.cli --start Hyderabad --goal Chennai
python -m Algopath.cli --start Hyderabad --goal Chennai --algo dijkstra
python -m Algopath.cli --random 40 --start N0 --goal N39
python -m Algopath.cli --benchmark
```

The CLI saves a PNG per search in `output/`. The Python engine uses an adjacency list in `graph.py` and a binary heap in `priority_queue.py`. `visualizer.py` uses NetworkX and Matplotlib to render the graph.

For Java, use JDK 17+ from the **repository root**.

```bash
javac -encoding UTF-8 *.java
java Main Hyderabad Chennai
java Main --benchmark
```
