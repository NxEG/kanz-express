import json
d = json.load(open('/tmp/live.json'))
print('top keys', list(d.keys()))
print('products', len(d['products']), 'categories', len(d.get('categories', [])), 'days', d.get('days'))
bad = [p['id'] for p in d['products'] if not p.get('scores') or p['scores'].get('total') is None]
print('missing scores', len(bad), bad[:5])
print('no gallery', len([p for p in d['products'] if not p.get('gallery')]))
print('no why', len([p for p in d['products'] if not p.get('why')]))
print('cats counts', [(c.get('id'), c.get('count')) for c in d.get('categories', [])])
print('sample', {k: type(v).__name__ for k, v in d['products'][0].items()})
