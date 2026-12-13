-- Physical table names are retained for existing Studio v1 readers.
CREATE TABLE studio_project (
  format VARCHAR NOT NULL,
  version INTEGER NOT NULL,
  source VARCHAR NOT NULL,
  workspace VARCHAR NOT NULL
);
CREATE TABLE studio_rows (
  ordinal BIGINT NOT NULL,
  cells VARCHAR[] NOT NULL
);
CREATE TABLE studio_values (
  ordinal BIGINT NOT NULL,
  field INTEGER NOT NULL,
  value DOUBLE,
  status VARCHAR NOT NULL
);
CREATE TABLE studio_observations (
  ordinal BIGINT NOT NULL,
  experiment VARCHAR NOT NULL,
  series VARCHAR NOT NULL,
  method VARCHAR NOT NULL,
  branch VARCHAR NOT NULL,
  step BIGINT NOT NULL,
  conditions VARCHAR NOT NULL,
  replicate VARCHAR NOT NULL
);
