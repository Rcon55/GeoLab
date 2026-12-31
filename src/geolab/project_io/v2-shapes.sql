SELECT c.table_name,
       string_agg(c.column_name || ':' || c.data_type, ',' ORDER BY c.ordinal_position) AS shape
FROM information_schema.columns c
JOIN information_schema.tables t USING (table_catalog, table_schema, table_name)
WHERE c.table_catalog = current_database()
  AND c.table_schema = 'main'
  AND t.table_type = 'BASE TABLE'
  AND (c.table_name = 'studio_project' OR c.table_name LIKE 'project\_%' ESCAPE '\')
GROUP BY c.table_name
