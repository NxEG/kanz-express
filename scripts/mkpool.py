import json

day = __import__('sys').argv[1]
sc = json.load(open('/tmp/scored.json'))
cur = json.load(open('data/curation.json'))['products']
prod = {p['id']: p for p in json.load(open('data/products.json'))['products']}
pool = {p['id']: p for p in sc}
for i in cur:
    if i in pool:
        continue
    if i in prod:
        pool[i] = {**prod[i], 'catMedian': prod[i].get('catMedian') or 0}
miss = [i for i in cur if i not in pool]
json.dump(list(pool.values()), open('/tmp/pool.json', 'w'), ensure_ascii=False)
print('pool', len(pool), 'missing', miss)
