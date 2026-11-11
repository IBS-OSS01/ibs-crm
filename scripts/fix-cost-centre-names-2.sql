-- cost centres that carry only the project number get "number – title" from the project's deal title
UPDATE docs SET data = json_set(data, '$.name',
    json_extract(data,'$.code') || ' – ' || (SELECT COALESCE(json_extract(p.data,'$.projectName'), json_extract(p.data,'$.dealTitle')) FROM docs p WHERE p.col='projects' AND p.id = json_extract(docs.data,'$.projectId'))),
  v = v + 1, u = CAST(strftime('%s','now') AS INTEGER) * 1000
WHERE col = 'finance_cost_centres' AND json_extract(data,'$.code') IS NOT NULL AND json_extract(data,'$.name') = json_extract(data,'$.code')
  AND (SELECT COALESCE(json_extract(p.data,'$.projectName'), json_extract(p.data,'$.dealTitle')) FROM docs p WHERE p.col='projects' AND p.id = json_extract(docs.data,'$.projectId')) IS NOT NULL;
INSERT INTO colstamp(col,u) VALUES('finance_cost_centres', CAST(strftime('%s','now') AS INTEGER) * 1000) ON CONFLICT(col) DO UPDATE SET u = MAX(colstamp.u+1, excluded.u);
