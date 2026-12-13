INSERT INTO studio_values
WITH cells AS (
  SELECT ordinal, regexp_replace(cells[?::BIGINT], '^[\s\p{Z}\x{FEFF}]+|[\s\p{Z}\x{FEFF}]+$', '', 'g') AS cell
  FROM studio_rows
), converted AS (
  SELECT ordinal, cell,
    CASE WHEN regexp_full_match(cell, CASE WHEN ? = '.'
      THEN '[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?'
      ELSE '[+-]?(?:[0-9]+(?:,[0-9]*)?|,[0-9]+)(?:[eE][+-]?[0-9]+)?' END)
      THEN try_cast(replace(cell, ',', '.') AS DOUBLE) * ? END AS number
  FROM cells
)
SELECT ordinal, ?, CASE WHEN isfinite(number) THEN number END,
  CASE WHEN cell IS NULL OR cell = '' THEN 'missing'
       WHEN isfinite(number) THEN 'valid' ELSE 'invalid' END
FROM converted
