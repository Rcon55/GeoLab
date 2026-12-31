-- The first table keeps the shape of version 1, so older readers reach the version and name it.
CREATE TABLE studio_project (
  format VARCHAR NOT NULL,
  version INTEGER NOT NULL,
  source VARCHAR NOT NULL,
  workspace VARCHAR NOT NULL
);
-- Local tables, pinned releases and well logs. The body describes a source and holds no measurements.
CREATE TABLE project_sources (
  position INTEGER NOT NULL,
  id VARCHAR NOT NULL,
  kind VARCHAR NOT NULL,
  body VARCHAR NOT NULL
);
-- Original cells. Corrections are kept apart.
CREATE TABLE project_rows (
  source VARCHAR NOT NULL,
  ordinal BIGINT NOT NULL,
  cells VARCHAR[] NOT NULL
);
CREATE TABLE project_patches (
  source VARCHAR NOT NULL,
  revision VARCHAR NOT NULL,
  position INTEGER NOT NULL,
  ordinal BIGINT NOT NULL,
  field INTEGER NOT NULL,
  original VARCHAR NOT NULL,
  previous VARCHAR NOT NULL,
  value VARCHAR NOT NULL,
  unit VARCHAR NOT NULL
);
-- Samples of a curve in parts. Position -1 holds depths in metres, a missing sample is NULL.
CREATE TABLE project_curves (
  source VARCHAR NOT NULL,
  position INTEGER NOT NULL,
  part INTEGER NOT NULL,
  samples DOUBLE[] NOT NULL
);
-- Objects of Studio. Other modules copy them without reading the body.
CREATE TABLE project_objects (
  position INTEGER NOT NULL,
  kind VARCHAR NOT NULL,
  id VARCHAR NOT NULL,
  body VARCHAR NOT NULL
);
CREATE TABLE project_assignments (
  category VARCHAR NOT NULL,
  record VARCHAR NOT NULL
);
