import json, sys, re
cat = json.load(open(sys.argv[1])); out = sys.argv[2]
DESC = {
 'users': 'Accounts for buyers, sellers and staff. `role` + `staff_role` drive authorization; `shop_id` links a seller to the one shop they own (there is no shop-staff model).',
 'refresh_tokens': 'Server-side refresh token records (hashed), with expiry and revocation.',
 'categories': 'Marketplace categories; `slug` is the natural key referenced by products.',
 'shops': 'A seller\'s booth. Public location is city/state only (rule 7). One shop per owner.',
 'products': 'Listings. `stock` NULL = made to order; per-variant stock lives in `variants` JSON.',
 'orders': 'Buyer checkout (parent of one vendor order per shop). Money in integer cents; `payment` JSON holds provider state.',
 'vendor_orders': 'Per-shop part of an order: items JSON (API source of truth), fees, payout, fulfilment status.',
 'order_items': 'Normalized copy of `vendor_orders.items`, written only by trigger; read-only for the API.',
 'order_status_history': 'Append-only status history written by trigger on every vendor order status change.',
 'refunds': 'Refund ledger per vendor order; a trigger caps refunds at what was paid.',
 'stripe_webhook_events': 'Receipts of processed Stripe webhook events (event id primary key, payload hash, outcome) used to ignore duplicates.',
 'seller_transfer_operations': 'Durable Stripe Connect transfer receipts, one per vendor order, with lease/retry state.',
 'payout_accounts': 'Stripe Connect account link per shop.',
 'verifications': 'Seller identity/INFORM Act verification state per shop.',
 'threads': 'Buyer-seller conversations; messages stored as a JSON array.',
 'reviews': 'Product reviews tied to a purchased vendor order.',
 'reports': 'Moderation reports on products, shops or reviews.',
 'settings': 'Key/value marketplace settings (fee rate, tax fallback rates, banners).',
 'audit_log': 'Append-only actor/action log (vb_app may insert actor/action only).',
 'schema_migrations': 'Migration receipts written by the migration driver; read-only for vb_app.',
}
GROUPS = [('Identity & access', ['users','refresh_tokens']), ('Catalog', ['categories','shops','products']),
 ('Orders', ['orders','vendor_orders','order_items','order_status_history','refunds']),
 ('Payments & payouts', ['stripe_webhook_events','seller_transfer_operations','payout_accounts']),
 ('Trust & community', ['verifications','threads','reviews','reports']), ('Platform', ['settings','audit_log','schema_migrations'])]
by = {t['table']: t for t in cat}
assert sorted(by) == sorted(DESC), (sorted(by), sorted(DESC))
def mtype(t):
    t = t.replace('timestamp with time zone','timestamptz').replace('character','char').replace('integer','int')
    return re.sub(r'[^a-zA-Z0-9_]', '_', t.split('(')[0]).strip('_') or 'text'
# ---------- ERD
lines = ['# VoxBazaar database ERD', '',
 'Generated from the catalog of a database built from `apps/api/db/migrations` 0001-0007 (schema `voxbazaar`), which is fingerprint-identical to Supabase Development (see `AUDIT_AND_GAP_REPORT.md`). Regenerate with `docs/database/audit/tools/catalog.sql` after any migration.', '',
 '## Relationships', '', '```mermaid', 'erDiagram']
rels = []
for t in cat:
    for c in t['constraints'] or []:
        if c['type'] == 'f':
            cols = c['cols']; nullable = any(not next(x for x in t['columns'] if x['name']==col)['notnull'] for col in cols)
            uniq = any(set(u['cols'] or []) == set(cols) for u in (t['constraints'] or []) if u['type'] in ('p','u'))
            card = ('|o' if nullable else '||') + '--' + ('o|' if uniq else 'o{')
            rels.append(f"  {c['fk_table']} {card} {t['table']} : \"{','.join(cols)}\"")
lines += sorted(set(rels)); lines += ['```', '', '## Entities (key columns)', '', '```mermaid', 'erDiagram']
for t in cat:
    pk = next((c['cols'] for c in t['constraints'] or [] if c['type']=='p'), [])
    fkcols = {col for c in t['constraints'] or [] if c['type']=='f' for col in c['cols']}
    lines.append(f"  {t['table']} {{")
    for col in t['columns']:
        if col['name'] in pk or col['name'] in fkcols or col['name'].endswith('_cents') or col['name'] in ('status','delivery','stock','payment','items','state','role','staff_role','email','slug'):
            key = 'PK' if col['name'] in pk else ('FK' if col['name'] in fkcols else '')
            lines.append(f"    {mtype(col['type'])} {col['name']}{(' ' + key) if key else ''}")
    lines.append('  }')
lines += ['```', '', 'Cardinality: `||--o{` required one-to-many, `|o--o{` optional parent, `||--o|` one-to-one. Composite foreign keys are labelled with all columns.', '']
open(out + '/ERD.md', 'w').write('\n'.join(lines))
# ---------- Data dictionary
dd = ['# VoxBazaar data dictionary', '',
 'Schema `voxbazaar`, migrations 0001-0007. Generated from the database catalog; descriptions are hand-written. Money is always integer cents. Row-level security is disabled by design; the API (`vb_app`) is the authorization boundary.', '',
 '`vb_app` column: **S** select, **I** insert, **U** update (column-level grants from `0004_runtime_privileges.sql`).', '', '## Tables', '']
for g, names in GROUPS:
    dd.append(f'- **{g}**: ' + ', '.join(f'[`{n}`](#{n})' for n in names))
dd.append('')
for g, names in GROUPS:
    dd += [f'## {g}', '']
    for n in names:
        t = by[n]
        dd += [f'### {n}', '', DESC[n], '', f"`vb_app` table privileges: {', '.join(t['app_table_privs'] or ['none'])}", '',
               '| Column | Type | Null | Default | vb_app |', '| --- | --- | --- | --- | --- |']
        for col in t['columns']:
            d = col['default'] or ('identity' if col['identity'] in ('a','d') else '')
            priv = ''.join(k for k, f in (('S','app_select'),('I','app_insert'),('U','app_update')) if col[f]) or '-'
            dd.append(f"| `{col['name']}` | {col['type']} | {'no' if col['notnull'] else 'yes'} | {('`'+d+'`') if d else ''} | {priv} |")
        cons = [c for c in t['constraints'] or [] if c['type'] != 'n']
        if cons:
            dd += ['', '| Constraint | Kind | Definition |', '| --- | --- | --- |']
            kind = {'p':'primary key','u':'unique','f':'foreign key','c':'check','t':'constraint trigger','x':'exclusion'}
            for c in cons:
                note = ' **(no covering index)**' if c['type']=='f' and not c['fk_indexed'] else ''
                dd.append(f"| `{c['name']}` | {kind.get(c['type'],c['type'])} | `{c['def'].replace('|','\\|')}`{note} |")
        if t['indexes']:
            dd += ['', 'Indexes:', ''] + [f"- `{i}`" for i in t['indexes']]
        if t['triggers']:
            dd += ['', 'Triggers:', ''] + [f"- `{x}`" for x in t['triggers']]
        dd.append('')
open(out + '/DATA_DICTIONARY.md', 'w').write('\n'.join(dd))
print('ok', len(rels), 'relationships')
