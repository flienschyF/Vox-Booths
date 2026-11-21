-- Read-only catalog extract (JSON) for gen_docs.py: tables, columns, constraints, indexes, triggers and vb_app privileges in schema voxbazaar.
WITH t AS (SELECT c.oid, c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='voxbazaar' AND c.relkind='r')
SELECT json_agg(json_build_object(
 'table', t.relname,
 'columns', (SELECT json_agg(json_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'notnull',a.attnotnull,
     'default',pg_get_expr(d.adbin,d.adrelid),'identity',a.attidentity::text,
     'app_select',has_column_privilege('vb_app',t.oid,a.attnum,'SELECT'),'app_insert',has_column_privilege('vb_app',t.oid,a.attnum,'INSERT'),
     'app_update',has_column_privilege('vb_app',t.oid,a.attnum,'UPDATE')) ORDER BY a.attnum)
   FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=t.oid AND a.attnum>0 AND NOT a.attisdropped),
 'constraints', (SELECT json_agg(json_build_object('name',co.conname,'type',co.contype::text,'def',pg_get_constraintdef(co.oid),
     'fk_table', CASE WHEN co.contype='f' THEN (SELECT relname FROM pg_class WHERE oid=co.confrelid) END,
     'cols', (SELECT json_agg(attname ORDER BY k.ord) FROM unnest(co.conkey) WITH ORDINALITY k(attnum,ord) JOIN pg_attribute a2 ON a2.attrelid=co.conrelid AND a2.attnum=k.attnum),
     'fk_indexed', CASE WHEN co.contype='f' THEN EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=co.conrelid AND (i.indkey::int2[])[0:array_length(co.conkey,1)-1] @> co.conkey AND (i.indkey::int2[])[0:array_length(co.conkey,1)-1] <@ co.conkey) END
   ) ORDER BY co.contype, co.conname) FROM pg_constraint co WHERE co.conrelid=t.oid),
 'indexes', (SELECT json_agg(pg_get_indexdef(i.indexrelid) ORDER BY 1) FROM pg_index i WHERE i.indrelid=t.oid),
 'triggers', (SELECT json_agg(pg_get_triggerdef(tg.oid) ORDER BY tg.tgname) FROM pg_trigger tg WHERE tg.tgrelid=t.oid AND NOT tg.tgisinternal),
 'app_table_privs', (SELECT json_agg(p ORDER BY p) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p WHERE has_table_privilege('vb_app',t.oid,p))
) ORDER BY t.relname) FROM t;
