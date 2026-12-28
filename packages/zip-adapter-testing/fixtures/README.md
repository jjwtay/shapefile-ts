# Fixtures

Zips as their makers publish them. Both sources are in the public domain.

| File                                  | Source                                                                                                                                       |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `cb_2023_us_state_20m.zip`            | [Cartographic boundary files](https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html), US Census Bureau |
| `ne_110m_admin_0_countries.zip`       | [Natural Earth](https://www.naturalearthdata.com)                                                                                            |
| `ne_110m_coastline.zip`               | Natural Earth                                                                                                                                |
| `ne_110m_populated_places_simple.zip` | Natural Earth                                                                                                                                |

The `.json.gz` beside each is what `ogr2ogr` makes of it. `npm run fixtures` writes it again.
