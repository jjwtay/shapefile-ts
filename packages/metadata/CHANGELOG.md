# @shapefile-ts/metadata

## 0.10.0

No changes in this release.

## 0.9.0

No changes in this release.

## 0.8.1

No changes in this release.

## 0.8.0

No changes in this release.

## 0.7.0

No changes in this release.

## 0.6.0

### Minor Changes

- d96ae65: Read and write metadata in ISO 19139 with `parseIsoMetadata` and `buildIsoMetadata`, and its catalog of fields, ISO 19110, with `parseIsoFeatureCatalogue` and `buildIsoFeatureCatalogue`. The entry point `@shapefile-ts/metadata/iso` has them with the types of all parts.

## 0.5.0

### Minor Changes

- df68aa4: New package `@shapefile-ts/metadata`: reads and writes the metadata of ArcGIS and FGDC, such as the `.shp.xml`. `metadataFormats` tells which of them a document has, and `fieldNames` gives the whole names of fields that a `.dbf` cuts after 10 bytes, with their aliases.
